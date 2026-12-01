import { useEffect, useMemo, useState } from 'react';
import { ListChecks, XCircle } from 'lucide-react';
import type { Job, JobStatus } from '@shared/types';
import { api, formatDate } from '../lib/api';
import { useApp, reportError } from '../store/app';
import { Badge, Button, Empty, PageHeader, Progress, cx } from '../components/ui';

const LABEL: Record<JobStatus, { t: string; tone: 'neutral' | 'accent' | 'ok' | 'warn' | 'err' | 'blue' }> = {
  queued: { t: 'Na fila', tone: 'neutral' },
  running: { t: 'Executando', tone: 'accent' },
  succeeded: { t: 'Concluída', tone: 'ok' },
  failed: { t: 'Falhou', tone: 'err' },
  cancelled: { t: 'Cancelada', tone: 'warn' },
  interrupted: { t: 'Interrompida', tone: 'warn' },
};

export function JobsPage() {
  const jobs = useApp((s) => s.jobs);
  const upsert = useApp((s) => s.upsertJob);
  const [filter, setFilter] = useState<'all' | 'active' | 'failed'>('all');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    api<Job[]>('jobs.list', { activeOnly: false, limit: 200 })
      .then((l) => l.forEach(upsert))
      .catch(reportError);
  }, [upsert]);
  const list = useMemo(
    () =>
      Object.values(jobs)
        .filter((j) => (filter === 'active' ? j.status === 'running' || j.status === 'queued' : filter === 'failed' ? j.status === 'failed' || j.status === 'interrupted' : true))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [jobs, filter],
  );
  return (
    <div>
      <PageHeader icon={<ListChecks className="h-5 w-5" />} title="Fila de tarefas" subtitle="Gerações, narrações, transcrições e renders — com progresso e cancelamento" />
      <div className="mb-3 flex gap-1.5">
        {(['all', 'active', 'failed'] as const).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} className={cx('rounded-full border px-3 py-1 text-xs', filter === f ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-fg')}>
            {{ all: 'Todas', active: 'Em andamento', failed: 'Com falha' }[f]}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <Empty icon={<ListChecks className="h-8 w-8" />} title="Nenhuma tarefa" />
      ) : (
        <ul className="space-y-2">
          {list.map((j) => {
            const active = j.status === 'running' || j.status === 'queued';
            return (
              <li key={j.id} className="rounded-xl border border-line bg-panel p-3">
                <div className="flex items-center gap-3">
                  <Badge tone={LABEL[j.status].tone}>{LABEL[j.status].t}</Badge>
                  <button type="button" className="min-w-0 flex-1 truncate text-left text-sm" onClick={() => setOpen(open === j.id ? null : j.id)}>
                    {j.title}
                  </button>
                  <span className="text-xs text-faint">{formatDate(j.createdAt)}</span>
                  {active && (
                    <Button size="sm" variant="ghost" onClick={() => api('jobs.cancel', { id: j.id }).catch(reportError)} icon={<XCircle className="h-3.5 w-3.5" />}>
                      Cancelar
                    </Button>
                  )}
                </div>
                {active && <Progress value={j.progress} className="mt-2" />}
                {(j.message || j.error) && <div className={cx('mt-1.5 text-xs', j.error ? 'text-err' : 'text-muted')}>{j.error ?? j.message}</div>}
                {open === j.id && (
                  <dl className="mt-2 grid grid-cols-[8rem_1fr] gap-1 rounded-lg bg-panel-2 p-2 text-xs">
                    <dt className="text-muted">Tipo</dt>
                    <dd>{j.kind}</dd>
                    <dt className="text-muted">Correlação</dt>
                    <dd className="font-mono">{j.correlationId}</dd>
                    <dt className="text-muted">Início / fim</dt>
                    <dd>
                      {formatDate(j.startedAt)} → {formatDate(j.finishedAt)}
                    </dd>
                    {j.result && (
                      <>
                        <dt className="text-muted">Resultado</dt>
                        <dd className="whitespace-pre-wrap break-all font-mono">{JSON.stringify(j.result, null, 2)}</dd>
                      </>
                    )}
                  </dl>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
