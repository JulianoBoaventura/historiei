import { useEffect, useState, useRef } from 'react';
import { ScrollText, Download, FileJson, Trash2, RefreshCw, Search, Package } from 'lucide-react';
import type { LogCategory, LogEvent, LogLevel } from '@shared/types';
import { LOG_CATEGORIES, LOG_LEVELS } from '@shared/types';
import { norm } from '../lib/hooks';
import { api, formatDate, onEvent } from '../lib/api';
import { useApp, useCurrentProject, reportError } from '../store/app';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, cx } from '../components/ui';
import { confirmDialog } from '../components/dialogs';

interface Usage {
  sinceDays: number;
  byProvider: Array<{ providerId: string; model: string; operations: number; inputTokens: number; outputTokens: number; units: number; unitLabel: string | null; estimatedCostUsd: number | null; hasUnpricedOperations: boolean }>;
  totalEstimatedCostUsd: number | null;
}

const LEVEL_TONE: Record<LogLevel, 'neutral' | 'blue' | 'warn' | 'err'> = { debug: 'neutral', info: 'blue', warn: 'warn', error: 'err' };

export function LogsPage() {
  const toast = useApp((s) => s.toast);
  const project = useCurrentProject();
  const [level, setLevel] = useState<LogLevel | ''>('');
  const [category, setCategory] = useState<LogCategory | ''>('');
  const [onlyProject, setOnlyProject] = useState(false);
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [items, setItems] = useState<LogEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(true);
  const [detail, setDetail] = useState<LogEvent | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const seq = useRef(0);

  const filters = () => ({
    levels: level ? [level] : undefined,
    categories: category ? [category] : undefined,
    projectId: onlyProject && project ? project.id : undefined,
    search: search.trim() || undefined,
    from: from ? new Date(from).toISOString() : undefined,
    limit: 500,
    offset: 0,
  });
  const load = async () => {
    const my = ++seq.current;
    setLoading(true);
    try {
      const r = await api<{ items: LogEvent[]; total: number }>('logs.query', filters());
      // Só a resposta do filtro mais recente é exibida.
      if (my !== seq.current) return;
      setItems(r.items);
      setTotal(r.total);
    } catch (err) {
      if (my === seq.current) reportError(err, 'Não foi possível carregar os logs');
    } finally {
      if (my === seq.current) setLoading(false);
    }
  };
  const loadMore = async () => {
    const my = seq.current;
    setLoadingMore(true);
    try {
      const r = await api<{ items: LogEvent[]; total: number }>('logs.query', { ...filters(), offset: items.length });
      if (my !== seq.current) return;
      setItems((xs) => {
        const seen = new Set(xs.map((x) => x.id));
        return [...xs, ...r.items.filter((x) => !seen.has(x.id))];
      });
      setTotal(r.total);
    } catch (err) {
      reportError(err, 'Não foi possível carregar mais eventos');
    } finally {
      setLoadingMore(false);
    }
  };
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, category, onlyProject, search, from]);
  useEffect(() => {
    api<Usage>('usage.summary', { sinceDays: 30 })
      .then(setUsage)
      .catch((err) => setUsageError((err as Error).message));
  }, []);
  useEffect(() => {
    if (!live) return;
    return onEvent<LogEvent>('log:new', (e) => {
      if (level && e.level !== level) return;
      if (category && e.category !== category) return;
      if (onlyProject && project && e.projectId !== project.id) return;
      if (search.trim() && !norm(`${e.message} ${e.action} ${e.details ? JSON.stringify(e.details) : ''}`).includes(norm(search.trim()))) return;
      if (from && e.ts < new Date(from).toISOString()) return;
      setItems((xs) => [e, ...xs].slice(0, 1000));
      setTotal((n) => n + 1);
    });
  }, [live, level, category, onlyProject, project, search, from]);

  const exportAs = async (format: 'json' | 'csv') => {
    try {
      const r = await api<{ saved: string | null }>('logs.export', { format, filters: { ...filters(), limit: 5000 } });
      if (r.saved) toast({ kind: 'success', title: 'Logs exportados', detail: r.saved });
    } catch (err) {
      reportError(err);
    }
  };
  const diagnostics = async () => {
    try {
      const r = await api<{ saved: string | null }>('logs.diagnostics');
      if (r.saved) toast({ kind: 'success', title: 'Pacote de diagnóstico salvo', detail: `${r.saved}\nSem chaves ou senhas. Revise antes de compartilhar.` });
    } catch (err) {
      reportError(err);
    }
  };
  const purge = async () => {
    if (!(await confirmDialog({ title: 'Limpar logs antigos', message: 'Remover eventos com mais de 30 dias? Exporte antes se precisar deles.', danger: true, confirmLabel: 'Limpar' }))) return;
    try {
      const n = await api<number>('logs.purge', { olderThanDays: 30 });
      toast({ kind: 'success', title: `${n} evento(s) removido(s)` });
      void load();
    } catch (err) {
      reportError(err);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        icon={<ScrollText className="h-5 w-5" />}
        title="Logs e uso"
        subtitle="Tudo que o app fez, com correlação, duração e status — sem chaves ou segredos"
        actions={
          <>
            <Button onClick={() => exportAs('csv')} icon={<Download className="h-4 w-4" />}>
              CSV
            </Button>
            <Button onClick={() => exportAs('json')} icon={<FileJson className="h-4 w-4" />}>
              JSON
            </Button>
            <Button onClick={diagnostics} icon={<Package className="h-4 w-4" />}>
              Pacote de diagnóstico
            </Button>
            <Button variant="ghost" onClick={purge} icon={<Trash2 className="h-4 w-4" />}>
              Limpar antigos
            </Button>
          </>
        }
      />
      {usageError && <p className="mb-3 text-xs text-warn">Resumo de uso indisponível: {usageError}</p>}
      {usage && usage.byProvider.length > 0 && (
        <Card title="Uso de provedores (30 dias)" className="mb-3">
          <table className="w-full text-xs">
            <thead className="text-left text-muted">
              <tr>
                <th className="pb-1">Provedor</th>
                <th>Modelo</th>
                <th>Operações</th>
                <th>Tokens entrada</th>
                <th>Tokens saída</th>
                <th>Outras unidades</th>
                <th>Custo estimado</th>
              </tr>
            </thead>
            <tbody>
              {usage.byProvider.map((u) => (
                <tr key={`${u.providerId}:${u.model}`} className="border-t border-line">
                  <td className="py-1">{u.providerId}</td>
                  <td className="font-mono">{u.model}</td>
                  <td>{u.operations}</td>
                  <td>{u.inputTokens.toLocaleString('pt-BR')}</td>
                  <td>{u.outputTokens.toLocaleString('pt-BR')}</td>
                  <td>{u.units ? `${u.units.toLocaleString('pt-BR')} ${u.unitLabel ?? ''}` : '—'}</td>
                  <td>{u.estimatedCostUsd != null ? `US$ ${u.estimatedCostUsd.toFixed(4)}${u.hasUnpricedOperations ? ' (parcial)' : ''}` : 'sem preço cadastrado'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-faint">Valores estimados a partir dos preços que você cadastrou em Configurações → Custos. A cobrança real é a do painel de cada provedor.</p>
        </Card>
      )}
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-faint" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar mensagem ou ação…" className="pl-8" />
        </div>
        <Select aria-label="Nível" value={level} onChange={(e) => setLevel(e.target.value as LogLevel | '')} className="w-32">
          <option value="">Todos os níveis</option>
          {LOG_LEVELS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </Select>
        <Select aria-label="Categoria" value={category} onChange={(e) => setCategory(e.target.value as LogCategory | '')} className="w-40">
          <option value="">Todas as categorias</option>
          {LOG_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
        <Field label="Desde" className="w-48">
          <Input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={onlyProject} onChange={(e) => setOnlyProject(e.target.checked)} disabled={!project} /> Só o projeto atual
        </label>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> Ao vivo
        </label>
        <Button size="icon" variant="ghost" aria-label="Recarregar" onClick={load}>
          <RefreshCw className="h-4 w-4" />
        </Button>
        <span className="ml-auto text-xs text-muted">{total} evento(s)</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-line">
        {loading ? (
          <div className="p-4">
            <Spinner />
          </div>
        ) : (
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-panel text-left text-muted">
              <tr>
                <th className="p-2">Quando</th>
                <th className="p-2">Nível</th>
                <th className="p-2">Categoria</th>
                <th className="p-2">Ação</th>
                <th className="p-2">Mensagem</th>
                <th className="p-2">Duração</th>
              </tr>
            </thead>
            <tbody>
              {items.map((e) => (
                <tr
                  key={e.id}
                  tabIndex={0}
                  aria-label={`Ver detalhes: ${e.action}`}
                  onClick={() => setDetail(e)}
                  onKeyDown={(k) => (k.key === 'Enter' || k.key === ' ') && (k.preventDefault(), setDetail(e))}
                  className={cx('cursor-pointer border-t border-line hover:bg-panel-2 focus-visible:bg-panel-2 focus-visible:outline-none', e.level === 'error' && 'bg-err/5')}
                >
                  <td className="whitespace-nowrap p-2 text-faint">{formatDate(e.ts)}</td>
                  <td className="p-2">
                    <Badge tone={LEVEL_TONE[e.level]}>{e.level}</Badge>
                  </td>
                  <td className="p-2">{e.category}</td>
                  <td className="p-2 font-mono">{e.action}</td>
                  <td className="max-w-xl truncate p-2">{e.message}</td>
                  <td className="p-2 text-faint">{e.durationMs != null ? `${e.durationMs} ms` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && items.length < total && (
          <div className="flex justify-center p-3">
            <Button size="sm" loading={loadingMore} onClick={loadMore}>
              Carregar mais ({total - items.length} restantes)
            </Button>
          </div>
        )}
      </div>
      {detail && (
        <Modal open onClose={() => setDetail(null)} title="Evento" width="max-w-2xl">
          <dl className="grid grid-cols-[8rem_1fr] gap-1.5 text-sm">
            {(
              [
                ['Quando', formatDate(detail.ts)],
                ['Nível', detail.level],
                ['Categoria', detail.category],
                ['Origem', detail.source === 'user' ? 'ação do usuário' : 'sistema'],
                ['Ação', detail.action],
                ['Status', detail.status],
                ['Mensagem', detail.message],
                ['Correlação', detail.correlationId ?? '—'],
                ['Projeto', detail.projectId ?? '—'],
                ['Duração', detail.durationMs != null ? `${detail.durationMs} ms` : '—'],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd className="break-words">{v}</dd>
              </div>
            ))}
          </dl>
          {detail.details && <pre className="mt-3 max-h-80 overflow-auto rounded-lg bg-panel-2 p-3 text-xs">{JSON.stringify(detail.details, null, 2)}</pre>}
        </Modal>
      )}
    </div>
  );
}
