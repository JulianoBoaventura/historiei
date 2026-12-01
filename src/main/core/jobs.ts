import type { Job, JobStatus } from '@shared/types';
import { all, get, run, parseJson } from '../db/database';
import { newCorrelationId, newId, nowIso } from './ids';
import { bus } from './events';
import { log } from './logger';
import { toAppError } from './errors';
import type { LogCategory } from '@shared/types';

export interface JobContext {
  signal: AbortSignal;
  jobId: string;
  correlationId: string;
  progress(value: number, message?: string): void;
}

export interface JobSpec<R extends Record<string, unknown>> {
  kind: string;
  title: string;
  category: LogCategory;
  projectId?: string | null;
  correlationId?: string;
  run: (ctx: JobContext) => Promise<R>;
}

interface Running {
  controller: AbortController;
}

const running = new Map<string, Running>();
const queue: Array<{ id: string; spec: JobSpec<Record<string, unknown>> }> = [];
let concurrency = 2;

export function setJobConcurrency(n: number): void {
  concurrency = Math.max(1, Math.min(8, n));
  pump();
}

interface JobRow {
  id: string;
  kind: string;
  title: string;
  status: JobStatus;
  progress: number;
  message: string;
  project_id: string | null;
  correlation_id: string;
  result: string | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

function rowToJob(r: JobRow): Job {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    status: r.status,
    progress: r.progress,
    message: r.message,
    projectId: r.project_id,
    correlationId: r.correlation_id,
    result: parseJson(r.result, null),
    error: r.error,
    createdAt: r.created_at,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
  };
}

export function getJob(id: string): Job | undefined {
  const r = get<JobRow>('SELECT * FROM jobs WHERE id = ?', id);
  return r ? rowToJob(r) : undefined;
}

export function listJobs(activeOnly: boolean, limit: number): Job[] {
  const rows = activeOnly
    ? all<JobRow>("SELECT * FROM jobs WHERE status IN ('queued','running') ORDER BY created_at DESC LIMIT ?", limit)
    : all<JobRow>('SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?', limit);
  return rows.map(rowToJob);
}

function emit(id: string): void {
  const j = getJob(id);
  if (j) bus.emitToRenderer('job:update', j);
}

/** Enfileira uma tarefa longa. Retorna imediatamente com o Job criado. */
export function enqueue<R extends Record<string, unknown>>(spec: JobSpec<R>): Job {
  const id = newId('job_');
  const correlationId = spec.correlationId ?? newCorrelationId();
  run(
    `INSERT INTO jobs (id, kind, title, status, progress, message, project_id, correlation_id, created_at)
     VALUES (?, ?, ?, 'queued', 0, 'Na fila', ?, ?, ?)`,
    id,
    spec.kind,
    spec.title,
    spec.projectId ?? null,
    correlationId,
    nowIso(),
  );
  queue.push({ id, spec: { ...spec, correlationId } as JobSpec<Record<string, unknown>> });
  emit(id);
  pump();
  return getJob(id)!;
}

function pump(): void {
  while (running.size < concurrency && queue.length) {
    const next = queue.shift()!;
    void execute(next.id, next.spec);
  }
}

async function execute(id: string, spec: JobSpec<Record<string, unknown>>): Promise<void> {
  const controller = new AbortController();
  running.set(id, { controller });
  const t0 = Date.now();
  run("UPDATE jobs SET status = 'running', started_at = ?, message = 'Em execução' WHERE id = ?", nowIso(), id);
  emit(id);
  log({
    category: spec.category,
    action: `${spec.kind}.start`,
    message: `Tarefa iniciada: ${spec.title}`,
    status: 'started',
    projectId: spec.projectId,
    correlationId: spec.correlationId,
    details: { jobId: id },
  });
  let lastEmit = 0;
  const ctx: JobContext = {
    signal: controller.signal,
    jobId: id,
    correlationId: spec.correlationId!,
    progress(value, message) {
      const v = Math.max(0, Math.min(1, value));
      if (message !== undefined) run('UPDATE jobs SET progress = ?, message = ? WHERE id = ?', v, message, id);
      else run('UPDATE jobs SET progress = ? WHERE id = ?', v, id);
      const now = Date.now();
      if (now - lastEmit > 150 || v >= 1) {
        lastEmit = now;
        emit(id);
      }
    },
  };
  try {
    const result = await spec.run(ctx);
    if (controller.signal.aborted) throw Object.assign(new Error('cancelado'), { name: 'AbortError' });
    run(
      "UPDATE jobs SET status = 'succeeded', progress = 1, message = 'Concluída', result = ?, finished_at = ? WHERE id = ?",
      JSON.stringify(result ?? {}),
      nowIso(),
      id,
    );
    log({
      category: spec.category,
      action: `${spec.kind}.done`,
      message: `Tarefa concluída: ${spec.title}`,
      status: 'ok',
      durationMs: Date.now() - t0,
      projectId: spec.projectId,
      correlationId: spec.correlationId,
      details: { jobId: id },
    });
  } catch (err) {
    const e = controller.signal.aborted ? toAppError(Object.assign(new Error('cancelado'), { name: 'AbortError' })) : toAppError(err);
    const status: JobStatus = e.code === 'CANCELLED' ? 'cancelled' : 'failed';
    run(
      'UPDATE jobs SET status = ?, message = ?, error = ?, finished_at = ? WHERE id = ?',
      status,
      status === 'cancelled' ? 'Cancelada' : 'Falhou',
      e.hint ? `${e.message} — ${e.hint}` : e.message,
      nowIso(),
      id,
    );
    log({
      level: status === 'cancelled' ? 'warn' : 'error',
      category: spec.category,
      action: `${spec.kind}.${status}`,
      message: `Tarefa ${status === 'cancelled' ? 'cancelada' : 'falhou'}: ${spec.title}${status === 'failed' ? ` — ${e.message}` : ''}`,
      status: status === 'cancelled' ? 'cancelled' : 'error',
      durationMs: Date.now() - t0,
      projectId: spec.projectId,
      correlationId: spec.correlationId,
      details: { jobId: id, errorCode: e.code },
    });
  } finally {
    running.delete(id);
    emit(id);
    pump();
  }
}

export function cancelJob(id: string): boolean {
  const r = running.get(id);
  if (r) {
    r.controller.abort();
    return true;
  }
  const idx = queue.findIndex((q) => q.id === id);
  if (idx >= 0) {
    queue.splice(idx, 1);
    run("UPDATE jobs SET status = 'cancelled', message = 'Cancelada', finished_at = ? WHERE id = ?", nowIso(), id);
    emit(id);
    return true;
  }
  return false;
}

/** Na inicialização: marca tarefas que estavam em andamento quando o app fechou. */
export function recoverInterruptedJobs(): number {
  const { changes } = run(
    "UPDATE jobs SET status = 'interrupted', message = 'Interrompida (o aplicativo foi fechado)', finished_at = ? WHERE status IN ('queued','running')",
    nowIso(),
  );
  if (changes) {
    log({
      level: 'warn',
      category: 'system',
      action: 'jobs.recover',
      status: 'info',
      message: `${changes} tarefa(s) interrompida(s) no encerramento anterior foram marcadas para revisão.`,
    });
  }
  return changes;
}

export function activeJobCount(): { running: number; queued: number } {
  return { running: running.size, queued: queue.length };
}

export function cancelAllJobs(): void {
  for (const r of running.values()) r.controller.abort();
  queue.length = 0;
}
