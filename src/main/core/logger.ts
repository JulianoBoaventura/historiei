import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LogCategory, LogEvent, LogLevel } from '@shared/types';
import { getDb } from '../db/database';
import { newId, nowIso } from './ids';
import { redact, redactString, truncate } from './redact';
import { bus } from './events';

export interface LogInput {
  level?: LogLevel;
  category: LogCategory;
  action: string;
  message: string;
  source?: 'user' | 'system';
  projectId?: string | null;
  correlationId?: string | null;
  status?: LogEvent['status'];
  durationMs?: number | null;
  details?: Record<string, unknown> | null;
}

let technicalLogDir: string | null = null;
let promptPolicy: 'full' | 'truncated' | 'none' = 'truncated';

export function configureLogger(opts: { technicalLogDir?: string; promptPolicy?: 'full' | 'truncated' | 'none' }): void {
  if (opts.technicalLogDir !== undefined) technicalLogDir = opts.technicalLogDir;
  if (opts.promptPolicy) promptPolicy = opts.promptPolicy;
}

/** Aplica a política de privacidade de prompts configurada pelo usuário. */
export function promptForLog(text: string | undefined | null): string | undefined {
  if (!text) return undefined;
  if (promptPolicy === 'none') return `[omitido pela política de privacidade — ${text.length} caracteres]`;
  if (promptPolicy === 'truncated') return truncate(redactString(text), 280);
  return redactString(text);
}

/**
 * Registra um evento de auditoria (persistente, consultável na Central de Logs)
 * e uma linha no log técnico diário (JSONL). Segredos são sempre redigidos.
 */
export function log(input: LogInput): LogEvent {
  const ev: LogEvent = {
    id: newId('log_'),
    ts: nowIso(),
    level: input.level ?? (input.status === 'error' ? 'error' : 'info'),
    category: input.category,
    source: input.source ?? 'system',
    action: input.action,
    message: redactString(input.message),
    projectId: input.projectId ?? null,
    correlationId: input.correlationId ?? null,
    status: input.status ?? 'info',
    durationMs: input.durationMs ?? null,
    details: input.details ? redact(input.details) : null,
  };
  try {
    getDb()
      .prepare(
        `INSERT INTO logs (id, ts, level, category, source, action, message, project_id, correlation_id, status, duration_ms, details)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        ev.id,
        ev.ts,
        ev.level,
        ev.category,
        ev.source,
        ev.action,
        ev.message,
        ev.projectId,
        ev.correlationId,
        ev.status,
        ev.durationMs,
        ev.details ? JSON.stringify(ev.details) : null,
      );
  } catch (err) {
    // O banco pode não estar disponível (ex.: falha na inicialização). Mantém o log técnico.
    console.error('[logger] falha ao persistir log', (err as Error).message);
  }
  writeTechnical(ev);
  bus.emitToRenderer('log:new', ev);
  return ev;
}

function writeTechnical(ev: LogEvent): void {
  if (!technicalLogDir) return;
  const file = join(technicalLogDir, `historiei-${ev.ts.slice(0, 10)}.jsonl`);
  appendFile(file, JSON.stringify(ev) + '\n').catch(() => undefined);
}

/** Ajudante para medir e registrar operações com início/fim. */
export async function traced<T>(
  base: Omit<LogInput, 'status' | 'durationMs' | 'message'> & { message: string },
  fn: () => Promise<T>,
  describeResult?: (r: T) => Record<string, unknown>,
): Promise<T> {
  const t0 = Date.now();
  try {
    const r = await fn();
    log({ ...base, status: 'ok', durationMs: Date.now() - t0, details: { ...base.details, ...(describeResult?.(r) ?? {}) } });
    return r;
  } catch (err) {
    const e = err as { code?: string; message?: string };
    log({
      ...base,
      level: e.code === 'CANCELLED' ? 'warn' : 'error',
      status: e.code === 'CANCELLED' ? 'cancelled' : 'error',
      durationMs: Date.now() - t0,
      message: `${base.message} — falhou: ${e.message ?? String(err)}`,
      details: { ...base.details, errorCode: e.code ?? 'INTERNAL' },
    });
    throw err;
  }
}
