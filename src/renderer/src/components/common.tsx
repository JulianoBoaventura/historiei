import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { FolderPlus, ImageOff, Music, Film, FileText, RefreshCw } from 'lucide-react';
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
  const load = async (refresh = false) => {
    if (!configured) {
      setModels([]);
      return;
    }
    setLoading(true);
    try {
      const list = await api<ModelInfo[]>('ai.models', { providerId, refresh });
      setModels(list);
      if (!model && list[0]) onChange(providerId, list[0].id);
    } catch (err) {
      reportError(err, 'Não foi possível carregar os modelos');
    } finally {
      setLoading(false);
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
  const reload = async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      setAssets(await api<Asset[]>('assets.list', { projectId, kind }));
    } catch (err) {
      reportError(err);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, kind]);
  return { assets, loading, reload, setAssets };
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
