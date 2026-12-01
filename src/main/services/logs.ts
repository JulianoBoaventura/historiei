import type { LogCategory, LogEvent, LogLevel } from '@shared/types';
import { all, get, likeContains, run, parseJson } from '../db/database';
import { log } from '../core/logger';

export interface LogFilters {
  from?: string;
  to?: string;
  levels?: LogLevel[];
  categories?: LogCategory[];
  projectId?: string;
  status?: string;
  correlationId?: string;
  search?: string;
  limit: number;
  offset: number;
}

interface Row {
  id: string;
  ts: string;
  level: LogLevel;
  category: LogCategory;
  source: 'user' | 'system';
  action: string;
  message: string;
  project_id: string | null;
  correlation_id: string | null;
  status: LogEvent['status'];
  duration_ms: number | null;
  details: string | null;
}

const toEvent = (r: Row): LogEvent => ({
  id: r.id,
  ts: r.ts,
  level: r.level,
  category: r.category,
  source: r.source,
  action: r.action,
  message: r.message,
  projectId: r.project_id,
  correlationId: r.correlation_id,
  status: r.status,
  durationMs: r.duration_ms,
  details: parseJson(r.details, null),
});

function whereClause(f: LogFilters): { sql: string; params: Array<string | number> } {
  const w: string[] = [];
  const p: Array<string | number> = [];
  if (f.from) {
    w.push('ts >= ?');
    p.push(f.from);
  }
  if (f.to) {
    w.push('ts <= ?');
    p.push(f.to);
  }
  if (f.levels?.length) {
    w.push(`level IN (${f.levels.map(() => '?').join(',')})`);
    p.push(...f.levels);
  }
  if (f.categories?.length) {
    w.push(`category IN (${f.categories.map(() => '?').join(',')})`);
    p.push(...f.categories);
  }
  if (f.projectId) {
    w.push('project_id = ?');
    p.push(f.projectId);
  }
  if (f.status) {
    w.push('status = ?');
    p.push(f.status);
  }
  if (f.correlationId) {
    w.push('correlation_id = ?');
    p.push(f.correlationId);
  }
  if (f.search) {
    w.push('(norm(message) LIKE ? OR norm(action) LIKE ? OR norm(details) LIKE ?)');
    const s = likeContains(f.search);
    p.push(s, s, s);
  }
  return { sql: w.length ? `WHERE ${w.join(' AND ')}` : '', params: p };
}

export function queryLogs(f: LogFilters): { items: LogEvent[]; total: number } {
  const { sql, params } = whereClause(f);
  const esc = f.search ? " ESCAPE '\\'" : '';
  const fixed = esc ? sql.replace(/LIKE \?/g, `LIKE ?${esc}`) : sql;
  const total = get<{ n: number }>(`SELECT COUNT(*) n FROM logs ${fixed}`, ...params)?.n ?? 0;
  const items = all<Row>(`SELECT * FROM logs ${fixed} ORDER BY ts DESC, id DESC LIMIT ? OFFSET ?`, ...params, f.limit, f.offset).map(toEvent);
  return { items, total };
}

function csvCell(v: unknown): string {
  const s = v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v);
  // Proteção contra injeção de fórmulas em planilhas.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportLogs(format: 'json' | 'csv', f: LogFilters): { fileName: string; content: string; count: number } {
  const { items } = queryLogs({ ...f, limit: 100_000, offset: 0 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  if (format === 'json') return { fileName: `historiei-logs-${stamp}.json`, content: JSON.stringify(items, null, 2), count: items.length };
  const cols: (keyof LogEvent)[] = ['ts', 'level', 'category', 'source', 'action', 'status', 'message', 'projectId', 'correlationId', 'durationMs', 'details'];
  const lines = [cols.join(','), ...items.map((e) => cols.map((c) => csvCell(e[c])).join(','))];
  return { fileName: `historiei-logs-${stamp}.csv`, content: lines.join('\n'), count: items.length };
}

export function purgeLogs(olderThanDays: number): number {
  const cutoff = new Date(Date.now() - olderThanDays * 86400_000).toISOString();
  const { changes } = run('DELETE FROM logs WHERE ts < ?', cutoff);
  log({ category: 'system', action: 'logs.purge', source: 'user', status: 'ok', message: `${changes} registro(s) de log com mais de ${olderThanDays} dias removidos.` });
  return changes;
}

export function applyRetention(days: number): void {
  const cutoff = new Date(Date.now() - days * 86400_000).toISOString();
  run('DELETE FROM logs WHERE ts < ?', cutoff);
}

export function recentErrors(limit = 10): LogEvent[] {
  return all<Row>("SELECT * FROM logs WHERE level = 'error' ORDER BY ts DESC LIMIT ?", limit).map(toEvent);
}
