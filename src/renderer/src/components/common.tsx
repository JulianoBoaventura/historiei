import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FolderPlus, ImageOff, Music, Film, FileText, RefreshCw, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { Asset, Job, ModelInfo } from '@shared/types';
import { api, mediaUrl } from '../lib/api';
import { useApp, useCurrentProject, reportError } from '../store/app';
import { Button, Empty, Progress, Select, cx } from './ui';

/** Exibe o conteúdo somente quando há um projeto selecionado. */
export function ProjectGate({ children }: { children: (projectId: string) => ReactNode }) {
  const project = useCurrentProject();
  const nav = useNavigate();
  if (!project)
    return (
      <Empty icon={<FolderPlus className="h-8 w-8" />} title="Nenhum projeto selecionado" action={<Button variant="primary" onClick={() => nav('/library?new=1')}>Criar projeto</Button>}>
        Projetos organizam histórias, personagens, mídias e publicações. Crie o primeiro para começar.
      </Empty>
    );
  return <>{children(project.id)}</>;
}

export function MediaThumb({ asset, className }: { asset: Asset; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (asset.kind === 'image' && !broken)
    return <img src={mediaUrl(asset.id)} alt={asset.title} loading="lazy" onError={() => setBroken(true)} className={cx('h-full w-full object-cover', className)} />;
  if (asset.kind === 'video')
    return <video src={mediaUrl(asset.id)} muted preload="metadata" className={cx('h-full w-full bg-black object-cover', className)} />;
  const Icon = asset.kind === 'audio' ? Music : asset.kind === 'subtitle' ? FileText : asset.kind === 'image' ? ImageOff : Film;
  return (
    <div className={cx('flex h-full w-full items-center justify-center bg-panel-2 text-faint', className)}>
      <Icon className="h-8 w-8" />
    </div>
  );
}

/** Acompanha uma tarefa (pelo store, atualizado via eventos). */
export function useJob(jobId: string | null): Job | null {
  return useApp((s) => (jobId ? (s.jobs[jobId] ?? null) : null));
}

export function JobInline({ jobId, onDone }: { jobId: string | null; onDone?: (j: Job) => void }) {
  const job = useJob(jobId);
  const [notified, setNotified] = useState<string | null>(null);
  useEffect(() => {
    if (job && ['succeeded', 'failed', 'cancelled'].includes(job.status) && notified !== job.id) {
      setNotified(job.id);
      onDone?.(job);
    }
  }, [job, notified, onDone]);
  if (!job) return null;
  const active = job.status === 'queued' || job.status === 'running';
  return (
    <div className="space-y-1.5 rounded-lg border border-line bg-panel-2 p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate">{job.title}</span>
        {active ? (
          <Button size="sm" variant="ghost" onClick={() => api('jobs.cancel', { id: job.id }).catch(reportError)}>
            Cancelar
          </Button>
        ) : (
          <span className={cx('text-xs', job.status === 'succeeded' ? 'text-ok' : job.status === 'failed' ? 'text-err' : 'text-warn')}>
            {job.status === 'succeeded' ? 'Concluída' : job.status === 'failed' ? 'Falhou' : 'Cancelada'}
          </span>
        )}
      </div>
      {active && <Progress value={job.progress} />}
      <div className="text-xs text-muted">{job.error ?? job.message}</div>
    </div>
  );
}

/** Seletor de provedor + modelo de chat (catálogo vivo da API do provedor). */
export function ChatModelPicker({
  providerId,
  model,
  onChange,
  compact,
  stacked,
}: {
  providerId: string;
  model: string;
  onChange: (providerId: string, model: string) => void;
  compact?: boolean;
  /** Empilha os seletores ocupando toda a largura (painéis laterais estreitos). */
  stacked?: boolean;
}) {
  const allProviders = useApp((s) => s.providers);
  const providers = useMemo(() => allProviders.filter((p) => p.kind.includes('chat')), [allProviders]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const configured = providers.find((p) => p.id === providerId)?.configured ?? false;
  const seq = useRef(0);
  const load = async (refresh = false) => {
    const mine = ++seq.current;
    if (!configured) {
      setModels([]);
      return;
    }
    setLoading(true);
    try {
      const list = await api<ModelInfo[]>('ai.models', { providerId, refresh });
      // Ignora respostas de um provedor que já foi trocado.
      if (mine !== seq.current) return;
      setModels(list);
      if (!model && list[0]) onChange(providerId, list[0].id);
    } catch (err) {
      if (mine === seq.current) reportError(err, 'Não foi possível carregar os modelos');
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providerId, configured]);
  return (
    <div className={cx('flex items-center gap-2', stacked ? 'flex-wrap' : compact ? '' : 'flex-wrap')}>
      <Select aria-label="Provedor" value={providerId} onChange={(e) => onChange(e.target.value, '')} className={stacked ? 'min-w-0 flex-1 basis-full' : 'w-44'}>
        {providers.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
            {p.configured ? '' : ' (não configurado)'}
          </option>
        ))}
      </Select>
      <Select aria-label="Modelo" value={model} onChange={(e) => onChange(providerId, e.target.value)} className={stacked ? 'min-w-0 flex-1' : 'w-64'} disabled={!configured || loading}>
        {!models.length && <option value="">{configured ? (loading ? 'Carregando modelos…' : 'Nenhum modelo') : 'Configure a chave'}</option>}
        {model && !models.some((m) => m.id === model) && <option value={model}>{model}</option>}
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label === m.id ? m.id : `${m.label} — ${m.id}`}
          </option>
        ))}
      </Select>
      <Button size="icon" variant="ghost" aria-label="Atualizar lista de modelos" title="Atualizar lista de modelos" onClick={() => load(true)} disabled={!configured}>
        <RefreshCw className={cx('h-4 w-4', loading && 'animate-spin')} />
      </Button>
    </div>
  );
}

export function useAssets(projectId: string | null, kind?: Asset['kind']) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const reload = async () => {
    const my = ++seq.current;
    if (!projectId) {
      setAssets([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await api<Asset[]>('assets.list', { projectId, kind });
      // Ignora respostas antigas (ex.: troca rápida de projeto).
      if (my === seq.current) setAssets(list);
    } catch (err) {
      if (my === seq.current) reportError(err, 'Não foi possível carregar as mídias');
    } finally {
      if (my === seq.current) setLoading(false);
    }
  };
  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, kind]);
  return { assets, loading, reload, setAssets };
}

/** Largura a partir da qual os painéis laterais (assistente, propriedades) ficam fixos ao lado. */
export const DOCK_BREAKPOINT = 1360;

/**
 * Painel lateral que fica ao lado do conteúdo em janelas largas e vira uma gaveta
 * (aberta por uma aba na borda direita) em janelas menores, para o editor não ficar espremido.
 */
export function SideDock({ label, icon, children, width = 'w-80' }: { label: string; icon?: ReactNode; children: ReactNode; width?: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Abrir ${label}`}
        aria-expanded={open}
        className="fixed right-0 top-1/2 z-30 flex -translate-y-1/2 items-center gap-1.5 rounded-l-lg border border-r-0 border-line bg-panel px-1.5 py-3 text-xs font-medium text-muted shadow-lg [writing-mode:vertical-rl] hover:text-fg min-[1360px]:hidden"
      >
        {icon}
        {label}
      </button>
      {open && <div className="fixed inset-0 z-40 bg-black/50 min-[1360px]:hidden" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside
        aria-label={label}
        className={cx(
          'shrink-0 overflow-y-auto',
          width,
          'max-[1359px]:fixed max-[1359px]:inset-y-0 max-[1359px]:right-0 max-[1359px]:z-50 max-[1359px]:w-[24rem] max-[1359px]:max-w-[90vw] max-[1359px]:border-l max-[1359px]:border-line max-[1359px]:bg-bg max-[1359px]:p-4 max-[1359px]:shadow-2xl',
          !open && 'max-[1359px]:hidden',
        )}
      >
        <div className="mb-2 flex items-center justify-between min-[1360px]:hidden">
          <span className="text-sm font-semibold">{label}</span>
          <Button variant="ghost" size="icon" aria-label={`Fechar ${label}`} onClick={() => setOpen(false)}>
            <X className="h-4 w-4" />
          </Button>
        </div>
        {children}
      </aside>
    </>
  );
}

/** Lista vazia por causa de filtros: diz isso e oferece limpar. */
export function FilteredEmpty({ onClear }: { onClear: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
      Nenhum resultado para os filtros atuais.
      <Button size="sm" variant="outline" onClick={onClear}>
        Limpar filtros
      </Button>
    </div>
  );
}

export function ProviderNotice({ capability }: { capability: 'chat' | 'image' | 'tts' | 'stt' | 'publish' }) {
  const allProviders = useApp((s) => s.providers);
  const providers = useMemo(() => allProviders.filter((p) => p.kind.includes(capability)), [allProviders, capability]);
  const nav = useNavigate();
  if (providers.some((p) => p.configured)) return null;
  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm">
      <span>
        Nenhum provedor configurado para esta função ({providers.map((p) => p.label).join(', ')}). Nada será simulado: configure uma chave para usar.
      </span>
      <Button size="sm" variant="outline" onClick={() => nav('/settings?tab=providers')}>
        Configurar
      </Button>
    </div>
  );
}
