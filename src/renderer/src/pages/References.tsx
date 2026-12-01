import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Library, Clapperboard, Link2, Upload, Trash2, RefreshCw, Sparkles, Palette, BookOpen, Wrench, Film, AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { Job, ModelInfo, ReferenceVideo, ReferenceStatus } from '@shared/types';
import { api, formatMs, mediaUrl, relativeTime } from '../lib/api';
import { withCostConfirm } from '../lib/actions';
import { useLoad } from '../lib/hooks';
import { useApp, reportError } from '../store/app';
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, Toggle, cx } from '../components/ui';
import { ChatModelPicker, JobInline, ProjectGate } from '../components/common';
import { confirmDialog } from '../components/dialogs';

type Detail = { reference: ReferenceVideo; frames: Array<{ timeMs: number; dataUrl: string }> };

const STATUS: Record<ReferenceStatus, { label: string; tone: 'neutral' | 'accent' | 'ok' | 'warn' | 'err' | 'blue' }> = {
  importing: { label: 'Baixando e medindo', tone: 'blue' },
  ready: { label: 'Medido', tone: 'neutral' },
  analyzing: { label: 'Analisando com IA', tone: 'blue' },
  analyzed: { label: 'Analisado', tone: 'ok' },
  failed: { label: 'Falhou', tone: 'err' },
};

export function ReferencesPage() {
  return <ProjectGate>{(projectId) => <ReferencesWorkspace projectId={projectId} />}</ProjectGate>;
}

function ReferencesWorkspace({ projectId }: { projectId: string }) {
  const { data: refs, loading, reload } = useLoad(() => api<ReferenceVideo[]>('references.list', { projectId }), [projectId], [] as ReferenceVideo[]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [importJob, setImportJob] = useState<string | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const selected = refs.find((r) => r.id === selectedId) ?? refs[0] ?? null;

  const started = async (r: { reference: ReferenceVideo; job: Job } | null) => {
    if (!r) return;
    setImportJob(r.job.id);
    setSelectedId(r.reference.id);
    setUrl('');
    await reload();
  };
  const addUrl = async () => {
    setBusy(true);
    try {
      await started(await api<{ reference: ReferenceVideo; job: Job }>('references.addUrl', { projectId, url }));
    } catch (err) {
      reportError(err, 'Não foi possível usar este link');
    } finally {
      setBusy(false);
    }
  };
  const addFile = async () => {
    try {
      await started(await api<{ reference: ReferenceVideo; job: Job } | null>('references.addFile', { projectId }));
    } catch (err) {
      reportError(err, 'Não foi possível importar o vídeo');
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        icon={<Clapperboard className="h-5 w-5" />}
        title="Vídeos de referência"
        subtitle="Opcional: cole o link de um vídeo para usar a animação, o ritmo e a estrutura dele como base de uma história nova e original. Criar histórias do zero continua igual."
        actions={
          <Button onClick={() => setToolsOpen(true)} icon={<Wrench className="h-4 w-4" />}>
            Configurar yt-dlp
          </Button>
        }
      />
      <Card className="mb-4">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void addUrl();
          }}
        >
          <Field label="Link do vídeo (Instagram, TikTok, YouTube, Kwai, Vimeo ou arquivo .mp4)" className="min-w-0 flex-1">
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.instagram.com/reel/…" aria-label="Link do vídeo de referência" />
          </Field>
          <Button type="submit" variant="primary" disabled={busy || url.trim().length < 8} icon={<Link2 className="h-4 w-4" />}>
            Baixar e medir
          </Button>
          <Button type="button" variant="ghost" onClick={addFile} icon={<Upload className="h-4 w-4" />}>
            ou importar arquivo
          </Button>
        </form>
        <p className="mt-2 flex items-start gap-1.5 text-xs text-muted">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          A medição (cortes, ritmo, cores, quadros) é local e gratuita. A análise com IA e a criação da história usam seu provedor e pedem confirmação. O HISTORIEI usa só a fórmula do vídeo: o vídeo original não entra no seu e a história gerada é nova.
        </p>
        {importJob && (
          <div className="mt-3">
            <JobInline jobId={importJob} onDone={() => void reload()} />
          </div>
        )}
      </Card>
      {loading ? (
        <Spinner />
      ) : !refs.length ? (
        <Empty icon={<Film className="h-8 w-8" />} title="Nenhum vídeo de referência neste projeto">
          Cole acima o link de um vídeo cujo estilo de animação, ritmo ou estrutura você quer usar como base.
        </Empty>
      ) : (
        <div className="flex min-h-0 flex-1 gap-4">
          <div className="w-72 shrink-0 space-y-2 overflow-y-auto pr-1">
            {refs.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedId(r.id)}
                className={cx('w-full rounded-xl border bg-panel p-3 text-left transition', r.id === selected?.id ? 'border-accent' : 'border-line hover:border-accent/50')}
              >
                <div className="truncate text-sm font-medium">{r.title}</div>
                <div className="mt-1 flex items-center gap-2 text-xs text-muted">
                  <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                  <span>{r.metrics ? formatMs(r.metrics.durationMs) : ''}</span>
                  <span className="ml-auto">{relativeTime(r.createdAt)}</span>
                </div>
              </button>
            ))}
          </div>
          <div className="min-w-0 flex-1 overflow-y-auto pr-1">{selected && <ReferenceDetail key={selected.id} id={selected.id} onChanged={reload} />}</div>
        </div>
      )}
      <ToolsModal open={toolsOpen} onClose={() => setToolsOpen(false)} />
    </div>
  );
}

function ReferenceDetail({ id, onChanged }: { id: string; onChanged: () => Promise<void> | void }) {
  const nav = useNavigate();
  const toast = useApp((s) => s.toast);
  const settings = useApp((s) => s.settings);
  const { data, loading, reload } = useLoad(() => api<Detail>('references.get', { id }), [id], null as Detail | null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [providerId, setProviderId] = useState(settings?.defaultChatProvider ?? 'anthropic');
  const [model, setModel] = useState(settings?.defaultChatModel ?? '');
  const [premise, setPremise] = useState('');
  const [title, setTitle] = useState('');
  const [applyStyle, setApplyStyle] = useState(true);
  const [transcribe, setTranscribe] = useState(false);
  const [stt, setStt] = useState<{ providerId: string; model: string }>({ providerId: 'openai', model: '' });
  const [lastStory, setLastStory] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    await reload();
    await onChanged();
  }, [reload, onChanged]);

  // Atualiza sozinho enquanto a referência está sendo baixada/analisada em outra tela.
  const status = data?.reference.status;
  useEffect(() => {
    if (status !== 'importing' && status !== 'analyzing') return;
    const t = setInterval(() => void refresh(), 3000);
    return () => clearInterval(t);
  }, [status, refresh]);

  if (loading && !data) return <Spinner />;
  if (!data) return null;
  const r = data.reference;
  const m = r.metrics;
  const p = r.profile;

  const run = async (fn: () => Promise<Job | null>) => {
    try {
      const job = await fn();
      if (job) {
        setJobId(job.id);
        await refresh();
      }
    } catch (err) {
      reportError(err);
    }
  };
  const analyze = () =>
    run(() =>
      withCostConfirm<Job, 'references.analyze'>('references.analyze', {
        id,
        providerId,
        model,
        transcribe: transcribe && !r.transcript && stt.model ? stt : null,
      }),
    );
  const createStory = () =>
    run(() => withCostConfirm<Job, 'references.createStory'>('references.createStory', { id, providerId, model, premise, title: title.trim() || undefined }));
  const createStyle = async () => {
    try {
      await api('references.createStyle', { id, applyToProject: applyStyle });
      if (applyStyle) await useApp.getState().refreshProjects();
      toast({ kind: 'success', title: 'Estilo criado a partir da referência', detail: applyStyle ? 'Já é o estilo do projeto.' : 'Disponível em Estilos visuais.' });
      await refresh();
    } catch (err) {
      reportError(err);
    }
  };
  const remove = async () => {
    if (!(await confirmDialog({ title: 'Excluir referência', message: `Excluir "${r.title}"? As histórias e estilos criados a partir dela continuam no projeto.`, danger: true, confirmLabel: 'Excluir' }))) return;
    try {
      await api('references.delete', { id, deleteVideo: true });
      await onChanged();
    } catch (err) {
      reportError(err);
    }
  };
  const onJobDone = (j: Job) => {
    void refresh();
    const storyId = (j.result as { storyId?: string } | null)?.storyId;
    if (j.status === 'succeeded' && storyId) setLastStory(storyId);
  };

  return (
    <div className="space-y-4 pb-6">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">{r.title}</h2>
          <div className="mt-0.5 truncate text-xs text-muted">
            {r.sourceKind === 'url' ? r.sourceUrl : 'Arquivo do computador'}
            {r.meta?.uploader ? ` · ${r.meta.uploader}` : ''}
          </div>
        </div>
        <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
        <Button size="sm" variant="ghost" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => run(() => api<Job>('references.remeasure', { id }))} disabled={!r.assetId}>
          Medir de novo
        </Button>
        <Button size="sm" variant="ghost" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={remove}>
          Excluir
        </Button>
      </div>
      {r.error && (
        <div className="flex items-start gap-2 rounded-lg border border-err/40 bg-err/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-err" />
          <span>{r.error}</span>
        </div>
      )}
      {jobId && <JobInline jobId={jobId} onDone={onJobDone} />}
      {lastStory && (
        <div className="flex items-center gap-2 rounded-lg border border-ok/40 bg-ok/10 p-3 text-sm">
          <CheckCircle2 className="h-4 w-4 text-ok" />
          <span className="flex-1">História nova criada com a base técnica da referência.</span>
          <Button size="sm" variant="primary" onClick={() => nav(`/stories?id=${lastStory}`)}>
            Abrir história
          </Button>
        </div>
      )}

      {m && (
        <Card title="Métricas medidas (local, sem custo)">
          <div className="flex flex-wrap gap-4">
            {r.assetId && <video src={mediaUrl(r.assetId)} controls preload="metadata" className="max-h-72 rounded-lg bg-black" aria-label="Vídeo de referência" />}
            <div className="grid min-w-64 flex-1 grid-cols-2 gap-x-6 gap-y-2 text-sm md:grid-cols-3">
              <Stat label="Duração" value={formatMs(m.durationMs)} />
              <Stat label="Formato" value={m.aspectRatio} />
              <Stat label="Planos (cortes)" value={String(m.shotCount)} />
              <Stat label="Duração média do plano" value={`${(m.avgShotMs / 1000).toFixed(1)} s`} />
              <Stat label="Cortes por minuto" value={String(m.cutsPerMinute)} />
              <Stat label="Cortes no gancho (3 s)" value={String(m.hookCuts)} />
              <Stat label="Som" value={m.soundRatio === null ? 'sem áudio' : `${Math.round(m.soundRatio * 100)}% do tempo`} />
              <Stat label="Fala" value={m.speech ? `${m.speech.wordsPerMinute} palavras/min` : '—'} />
              {m.color && (
                <div className="col-span-2 md:col-span-1">
                  <div className="text-xs text-muted">Paleta</div>
                  <div className="mt-1 flex gap-1">
                    {m.color.palette.map((c) => (
                      <span key={c} title={c} className="h-5 w-5 rounded border border-line" style={{ background: c }} />
                    ))}
                  </div>
                </div>
              )}
              <div className="col-span-2 md:col-span-3">
                <div className="text-xs text-muted">Ritmo (cortes ao longo do vídeo)</div>
                <div className="mt-1 flex h-10 items-end gap-1" aria-label="Curva de ritmo">
                  {m.pacingCurve.map((v, i) => (
                    <span key={i} className="flex-1 rounded-t bg-accent/70" style={{ height: `${Math.max(6, (v / Math.max(1, ...m.pacingCurve)) * 100)}%` }} title={`${v} corte(s)`} />
                  ))}
                </div>
              </div>
            </div>
          </div>
          {data.frames.length > 0 && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {data.frames.map((f) => (
                <figure key={f.timeMs} className="shrink-0">
                  <img src={f.dataUrl} alt={`Quadro em ${formatMs(f.timeMs)}`} className="h-28 rounded-md border border-line object-cover" />
                  <figcaption className="text-center text-[11px] text-muted">{(f.timeMs / 1000).toFixed(1)} s</figcaption>
                </figure>
              ))}
            </div>
          )}
        </Card>
      )}

      {m && (
        <Card title="Análise com IA">
          <div className="space-y-3">
            <p className="text-sm text-muted">A IA vê os quadros-chave, as métricas e a fala (se houver) e descreve a fórmula: estética, gancho, estrutura, ritmo e narração. Use um modelo com suporte a imagens.</p>
            <ChatModelPicker
              providerId={providerId}
              model={model}
              onChange={(pid, mid) => {
                setProviderId(pid);
                setModel(mid);
              }}
            />
            {!r.transcript && <SttOption enabled={transcribe} onEnabled={setTranscribe} value={stt} onChange={setStt} />}
            <TranscriptEditor reference={r} onSaved={refresh} />
            <Button variant="primary" icon={<Sparkles className="h-4 w-4" />} onClick={analyze} disabled={!model || r.status === 'importing'}>
              {p ? 'Analisar de novo' : 'Analisar com IA'}
            </Button>
            {p && <ProfileView reference={r} />}
            {p && p.skills.length > 0 && (
              <div className="rounded-lg border border-line p-3 text-sm">
                <div className="mb-2 flex items-center gap-2">
                  <Library className="h-4 w-4" />
                  <span className="flex-1 font-medium">{r.skillIds.length} skill(s) somada(s) à biblioteca</span>
                  <Button size="sm" variant="ghost" onClick={() => nav('/skills')}>
                    Abrir biblioteca
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {p.skills.map((s) => (
                    <Badge key={`${s.category}:${s.name}`} tone={s.category === 'audio' ? 'blue' : s.category === 'design' ? 'accent' : 'ok'}>
                      {s.name}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Card>
      )}

      {p && (
        <Card title="Usar como base">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-sm font-medium">
                <Palette className="h-4 w-4" /> Estilo visual
              </h3>
              <p className="text-xs text-muted">Cria um estilo com a estética descrita pela IA e o acabamento de cor medido no vídeo. Sem custo.</p>
              <Toggle checked={applyStyle} onChange={setApplyStyle} label="Aplicar como estilo do projeto" />
              <Button onClick={createStyle} icon={<Palette className="h-4 w-4" />}>
                {r.styleId ? 'Criar outro estilo' : 'Criar estilo'}
              </Button>
              {r.styleId && (
                <Button variant="ghost" size="sm" onClick={() => nav('/styles')}>
                  Ver em Estilos visuais
                </Button>
              )}
            </div>
            <div className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-sm font-medium">
                <BookOpen className="h-4 w-4" /> História nova com a mesma base
              </h3>
              <p className="text-xs text-muted">
                Mesma duração ({formatMs(m?.durationMs)}), mesmas durações de cena, mesmo tipo de gancho e de final, mas com enredo, personagens e falas novos.
              </p>
              <Field label="Sobre o que é a SUA história?">
                <Textarea rows={3} value={premise} onChange={(e) => setPremise(e.target.value)} placeholder="Ex.: a origem do café contada por um grão de café curioso" />
              </Field>
              <Field label="Título (opcional)">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} />
              </Field>
              <Button variant="primary" icon={<BookOpen className="h-4 w-4" />} onClick={createStory} disabled={!model}>
                Criar história original
              </Button>
              {r.storyIds.length > 0 && <p className="text-xs text-muted">{r.storyIds.length} história(s) já criada(s) a partir desta referência — veja em Histórias e roteiros.</p>}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}

function SttOption({ enabled, onEnabled, value, onChange }: { enabled: boolean; onEnabled: (v: boolean) => void; value: { providerId: string; model: string }; onChange: (v: { providerId: string; model: string }) => void }) {
  const all = useApp((s) => s.providers);
  const providers = useMemo(() => all.filter((p) => p.kind.includes('stt')), [all]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const configured = providers.find((p) => p.id === value.providerId)?.configured ?? false;
  useEffect(() => {
    if (!enabled || !configured) return setModels([]);
    api<ModelInfo[]>('stt.models', { providerId: value.providerId })
      .then((m) => {
        setModels(m);
        if (!m.some((x) => x.id === value.model) && m[0]) onChange({ ...value, model: m[0].id });
      })
      .catch(reportError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, value.providerId, configured]);
  return (
    <div className="space-y-2">
      <Toggle checked={enabled} onChange={onEnabled} label="Transcrever a fala antes (o link não trouxe legenda; pode gerar custo)" />
      {enabled && (
        <div className="flex flex-wrap gap-2">
          <Select aria-label="Provedor de transcrição" value={value.providerId} onChange={(e) => onChange({ providerId: e.target.value, model: '' })} className="w-44">
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
                {p.configured ? '' : ' (não configurado)'}
              </option>
            ))}
          </Select>
          <Select aria-label="Modelo de transcrição" value={value.model} onChange={(e) => onChange({ ...value, model: e.target.value })} className="w-56" disabled={!models.length}>
            {!models.length && <option value="">{configured ? 'Carregando…' : 'Configure a chave'}</option>}
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </Select>
        </div>
      )}
    </div>
  );
}

function TranscriptEditor({ reference, onSaved }: { reference: ReferenceVideo; onSaved: () => Promise<void> | void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(reference.transcript);
  const save = async () => {
    try {
      await api('references.update', { id: reference.id, patch: { transcript: text } });
      setOpen(false);
      await onSaved();
    } catch (err) {
      reportError(err);
    }
  };
  return (
    <div className="text-sm">
      <button type="button" className="text-accent hover:underline" onClick={() => setOpen((v) => !v)}>
        {reference.transcript ? `Transcrição (${reference.transcriptSource || 'manual'})` : 'Colar a transcrição manualmente'}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <Textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="Cole aqui o texto falado no vídeo (opcional)" />
          <Button size="sm" onClick={save}>
            Salvar transcrição
          </Button>
        </div>
      )}
    </div>
  );
}

function ProfileView({ reference }: { reference: ReferenceVideo }) {
  const p = reference.profile!;
  const row = (k: string, v: string) =>
    v ? (
      <div>
        <span className="text-muted">{k}: </span>
        {v}
      </div>
    ) : null;
  return (
    <div className="space-y-3 rounded-lg border border-line bg-panel-2 p-3 text-sm">
      <div className="text-xs text-muted">Analisado por {reference.profileModel}</div>
      <p>{p.summary}</p>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1">
          <h4 className="font-medium">Formato</h4>
          {row('Gênero', p.format.genre)}
          {row('Tom', p.format.tone)}
          {row('Público', p.format.audience)}
          {row('Narrativa', p.format.narrativeMode)}
          {row('Áudio', [p.audio.voice, p.audio.music, p.audio.sfx].filter(Boolean).join(' · '))}
        </div>
        <div className="space-y-1">
          <h4 className="font-medium">Estética</h4>
          {row('Técnica', `${p.visual.medium}${p.visual.description ? ` — ${p.visual.description}` : ''}`)}
          {row('Paleta', p.visual.palette)}
          {row('Luz', p.visual.lighting)}
          {row('Câmera', p.visual.camera)}
          {row('Texto na tela', p.visual.onScreenText)}
          {p.visual.promptSuffix && <code className="block rounded bg-panel p-2 text-xs">{p.visual.promptSuffix}</code>}
        </div>
      </div>
      <div className="space-y-1">
        <h4 className="font-medium">Estrutura</h4>
        {row('Gancho', `${p.structure.hook.technique}${p.structure.hook.description ? ` — ${p.structure.hook.description}` : ''}`)}
        <ol className="list-decimal space-y-0.5 pl-5">
          {p.structure.beats.map((b, i) => (
            <li key={i}>
              <span className="font-medium">{b.name}</span> <span className="text-muted">({b.startSec}–{b.endSec} s)</span> {b.purpose}
            </li>
          ))}
        </ol>
        {row('Final', `${p.structure.ending.description}${p.structure.ending.loopsToStart ? ' (fecha em loop)' : ''}`)}
        {row('Ritmo', p.pacing)}
      </div>
      {p.retentionTechniques.length > 0 && (
        <div>
          <h4 className="font-medium">Técnicas de retenção</h4>
          <ul className="list-disc pl-5">
            {p.retentionTechniques.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      {p.doNotCopy.length > 0 && (
        <div>
          <h4 className="font-medium">Não copiar (próprio do original)</h4>
          <ul className="list-disc pl-5 text-muted">
            {p.doNotCopy.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ToolsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useApp((s) => s.settings);
  const updateSettings = useApp((s) => s.updateSettings);
  const [status, setStatus] = useState<{ ok: boolean; detail: string } | null>(null);
  const [path, setPath] = useState(settings?.ytDlpPath ?? '');
  const check = useCallback(async () => {
    setStatus(null);
    try {
      setStatus((await api<{ ytDlp: { ok: boolean; detail: string } }>('references.tools')).ytDlp);
    } catch (err) {
      reportError(err);
    }
  }, []);
  useEffect(() => {
    if (open) void check();
  }, [open, check]);
  const pick = async () => {
    const [f] = await api<string[]>('app.pickFiles', { title: 'Selecione yt-dlp.exe', kind: 'any', multiple: false });
    if (f) {
      setPath(f);
      await updateSettings({ ytDlpPath: f });
      await check();
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Baixar vídeos por link (yt-dlp)" width="max-w-xl">
      <div className="space-y-3 text-sm">
        <p className="text-muted">
          Para links do Instagram, TikTok, YouTube e outros sites o HISTORIEI usa o <strong>yt-dlp</strong>, um programa gratuito. Baixe o <code>yt-dlp.exe</code> na página de versões do projeto
          yt-dlp no GitHub e aponte o caminho abaixo. Links diretos para arquivos .mp4 e a importação de arquivos funcionam sem ele.
        </p>
        <div className={cx('rounded-lg border p-2', status?.ok ? 'border-ok/40 text-ok' : 'border-line text-muted')}>{status ? status.detail : 'Verificando…'}</div>
        <Field label="Caminho do yt-dlp (opcional se estiver no PATH)">
          <div className="flex gap-2">
            <Input value={path} onChange={(e) => setPath(e.target.value)} onBlur={() => void updateSettings({ ytDlpPath: path }).then(check)} placeholder="C:\\Ferramentas\\yt-dlp.exe" />
            <Button onClick={pick}>Procurar…</Button>
          </div>
        </Field>
        <Field label="Usar login do navegador (Instagram e TikTok costumam exigir)" hint="O yt-dlp lê os cookies do navegador em que você já está logado. O Firefox é o mais confiável no Windows; com Chrome/Edge, feche o navegador antes de baixar.">
          <Select value={settings?.ytDlpCookiesBrowser ?? ''} onChange={(e) => void updateSettings({ ytDlpCookiesBrowser: e.target.value as never })}>
            <option value="">Não usar</option>
            <option value="firefox">Firefox</option>
            <option value="edge">Microsoft Edge</option>
            <option value="chrome">Google Chrome</option>
            <option value="brave">Brave</option>
            <option value="opera">Opera</option>
          </Select>
        </Field>
        <div className="flex justify-end">
          <Button variant="primary" onClick={onClose}>
            Fechar
          </Button>
        </div>
      </div>
    </Modal>
  );
}
