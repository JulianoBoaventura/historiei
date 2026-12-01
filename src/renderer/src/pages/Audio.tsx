import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { AudioLines, Mic, Captions, Upload, Trash2, FolderOpen, Download, RefreshCw, Play } from 'lucide-react';
import type { Asset, Job, ModelInfo } from '@shared/types';
import { readingStats } from '@shared/text';
import { api, formatBytes, formatDate, formatMs, mediaUrl } from '../lib/api';
import { withCostConfirm } from '../lib/actions';
import { useApp, reportError } from '../store/app';
import { Badge, Button, Card, Empty, Field, Input, PageHeader, Select, Spinner, Tabs, Textarea, cx } from '../components/ui';
import { JobInline, ProjectGate, ProviderNotice, useAssets } from '../components/common';
import { confirmDialog } from '../components/dialogs';

interface Voice {
  id: string;
  label: string;
  description?: string;
  previewUrl?: string;
}

export function AudioPage() {
  const [tab, setTab] = useState<'tts' | 'stt' | 'library'>('tts');
  return (
    <ProjectGate>
      {(projectId) => (
        <div className="flex h-full min-h-0 flex-col">
          <PageHeader
            icon={<AudioLines className="h-5 w-5" />}
            title="Áudio"
            subtitle="Narração com IA, transcrição e trilhas"
            actions={
              <Tabs
                value={tab}
                onChange={setTab}
                items={[
                  { id: 'tts', label: 'Narração', icon: <Mic className="h-3.5 w-3.5" /> },
                  { id: 'stt', label: 'Transcrição', icon: <Captions className="h-3.5 w-3.5" /> },
                  { id: 'library', label: 'Biblioteca', icon: <AudioLines className="h-3.5 w-3.5" /> },
                ]}
              />
            }
          />
          {/* TTS e STT ficam montados para não perder o texto digitado ao trocar de aba. */}
          <div className={tab === 'tts' ? 'contents' : 'hidden'}>
            <TtsTab projectId={projectId} />
          </div>
          <div className={tab === 'stt' ? 'contents' : 'hidden'}>
            <SttTab projectId={projectId} />
          </div>
          {tab === 'library' && <AudioLibrary projectId={projectId} />}
        </div>
      )}
    </ProjectGate>
  );
}

function TtsTab({ projectId }: { projectId: string }) {
  const prefill = (useLocation().state ?? {}) as { text?: string; title?: string };
  const nav = useNavigate();
  const toast = useApp((s) => s.toast);
  const allProviders = useApp((s) => s.providers);
  const providers = useMemo(() => allProviders.filter((p) => p.kind.includes('tts')), [allProviders]);
  const [providerId, setProviderId] = useState(() => providers.find((p) => p.configured)?.id ?? providers[0]?.id ?? 'elevenlabs');
  const [voices, setVoices] = useState<Voice[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [caps, setCaps] = useState({ supportsSpeed: false, supportsInstructions: false });
  const [voice, setVoice] = useState('');
  const [model, setModel] = useState('');
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState(prefill.text ?? '');
  const [title, setTitle] = useState(prefill.title ? `Narração — ${prefill.title}` : '');
  const [speed, setSpeed] = useState(1);
  const [instructions, setInstructions] = useState('');
  const [format, setFormat] = useState<'mp3' | 'wav'>('mp3');
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ assetId: string; subtitleAssetId: string | null } | null>(null);
  const configured = providers.find((p) => p.id === providerId)?.configured ?? false;

  const load = async () => {
    if (!configured) {
      setVoices([]);
      setModels([]);
      return;
    }
    setLoading(true);
    try {
      const r = await api<{ voices: Voice[]; models: ModelInfo[]; supportsSpeed: boolean; supportsInstructions: boolean }>('tts.voices', { providerId });
      setVoices(r.voices);
      setModels(r.models);
      setCaps({ supportsSpeed: r.supportsSpeed, supportsInstructions: r.supportsInstructions });
      setVoice((v) => (r.voices.some((x) => x.id === v) ? v : (r.voices[0]?.id ?? '')));
      setModel((m) => (r.models.some((x) => x.id === m) ? m : (r.models[0]?.id ?? '')));
    } catch (err) {
      reportError(err, 'Não foi possível carregar vozes e modelos');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providerId, configured]);

  const generate = async () => {
    setBusy(true);
    setResult(null);
    try {
      const job = await withCostConfirm<Job, 'tts.generate'>('tts.generate', {
        projectId,
        providerId,
        model,
        voice,
        text: text.trim(),
        speed: caps.supportsSpeed && speed !== 1 ? speed : undefined,
        instructions: caps.supportsInstructions && instructions.trim() ? instructions.trim() : undefined,
        format,
        title: title.trim() || undefined,
      });
      if (job) setJobId(job.id);
    } catch (err) {
      reportError(err, 'Não foi possível iniciar a narração');
    } finally {
      setBusy(false);
    }
  };

  const stats = readingStats(text);
  const selectedVoice = voices.find((v) => v.id === voice);

  return (
    <>
      <ProviderNotice capability="tts" />
      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[1fr_22rem]">
        <Card title="Texto da narração">
          <Textarea aria-label="Texto" value={text} onChange={(e) => setText(e.target.value)} rows={18} className="text-[15px] leading-7" placeholder="Cole ou escreva o roteiro. Frases curtas, números em dígitos." />
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted">
            <span>{text.length.toLocaleString('pt-BR')} caracteres</span>
            <span>{stats.words} palavras</span>
            <span>≈ {stats.seconds} s em ritmo médio</span>
            <span className="text-faint">Vozes lentas costumam pedir um texto ~20% menor (use “Encurtar ~20%” em Histórias).</span>
          </div>
        </Card>
        <Card title="Voz e geração">
          <div className="space-y-3">
            <Field label="Provedor">
              <Select value={providerId} onChange={(e) => setProviderId(e.target.value)}>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                    {p.configured ? '' : ' (não configurado)'}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Voz">
              <div className="flex gap-1">
                <Select value={voice} onChange={(e) => setVoice(e.target.value)} disabled={!configured || loading}>
                  {!voices.length && <option value="">{configured ? (loading ? 'Carregando…' : 'Nenhuma voz') : 'Configure a chave'}</option>}
                  {voices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </Select>
                <Button size="icon" variant="ghost" aria-label="Atualizar vozes" onClick={load} disabled={!configured}>
                  <RefreshCw className={cx('h-4 w-4', loading && 'animate-spin')} />
                </Button>
              </div>
            </Field>
            {selectedVoice?.description && <p className="text-xs text-muted">{selectedVoice.description}</p>}
            {selectedVoice?.previewUrl && /^https:\/\//.test(selectedVoice.previewUrl) && (
              <p className="text-xs text-faint">Prévia da voz disponível no site do provedor (não é baixada automaticamente).</p>
            )}
            <Field label="Modelo">
              <Select value={model} onChange={(e) => setModel(e.target.value)} disabled={!models.length}>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </Field>
            {caps.supportsSpeed && (
              <Field label={`Velocidade (${speed.toFixed(2)}×)`}>
                <input type="range" min={0.5} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="accent-[var(--c-accent)]" />
              </Field>
            )}
            {caps.supportsInstructions && (
              <Field label="Instruções de interpretação (opcional)">
                <Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={2} placeholder="Tom grave de documentário, pausas dramáticas." />
              </Field>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Field label="Formato">
                <Select value={format} onChange={(e) => setFormat(e.target.value as 'mp3' | 'wav')}>
                  <option value="mp3">MP3</option>
                  <option value="wav">WAV</option>
                </Select>
              </Field>
              <Field label="Título">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Narração" />
              </Field>
            </div>
            <Button variant="primary" className="w-full justify-center" loading={busy} disabled={!configured || !voice || !model || !text.trim()} onClick={generate} icon={<Mic className="h-4 w-4" />}>
              Gerar narração
            </Button>
            {providerId === 'elevenlabs' && <p className="text-[11px] text-faint">A ElevenLabs devolve o tempo de cada caractere: as legendas palavra por palavra são criadas automaticamente.</p>}
            <JobInline
              jobId={jobId}
              onDone={(j) => {
                if (j.status === 'succeeded' && j.result) {
                  setResult({ assetId: String(j.result.assetId), subtitleAssetId: (j.result.subtitleAssetId as string | null) ?? null });
                  if (j.result.subtitleAssetId) toast({ kind: 'success', title: 'Legendas sincronizadas criadas' });
                }
              }}
            />
            {result && (
              <div className="space-y-2 rounded-lg border border-ok/30 bg-ok/10 p-3">
                <audio controls src={mediaUrl(result.assetId)} className="w-full" />
                <div className="flex gap-2">
                  {result.subtitleAssetId && (
                    <Button size="sm" onClick={() => nav(`/subtitles?id=${result.subtitleAssetId}`)} icon={<Captions className="h-3.5 w-3.5" />}>
                      Abrir legendas
                    </Button>
                  )}
                  <Button size="sm" onClick={() => nav('/editor')} icon={<Play className="h-3.5 w-3.5" />}>
                    Montar vídeo
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}

function SttTab({ projectId }: { projectId: string }) {
  const nav = useNavigate();
  const allProviders = useApp((s) => s.providers);
  const providers = useMemo(() => allProviders.filter((p) => p.kind.includes('stt')), [allProviders]);
  const { assets: audios } = useAssets(projectId, 'audio');
  const { assets: videos } = useAssets(projectId, 'video');
  const media = useMemo(() => [...audios, ...videos], [audios, videos]);
  const [assetId, setAssetId] = useState('');
  const [providerId, setProviderId] = useState(() => providers.find((p) => p.configured)?.id ?? providers[0]?.id ?? 'openai');
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [model, setModel] = useState('');
  const [language, setLanguage] = useState('pt');
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const configured = providers.find((p) => p.id === providerId)?.configured ?? false;

  useEffect(() => {
    if (!assetId && media[0]) setAssetId(media[0].id);
  }, [media, assetId]);
  useEffect(() => {
    if (!configured) {
      setModels([]);
      return;
    }
    api<ModelInfo[]>('stt.models', { providerId })
      .then((m) => {
        setModels(m);
        setModel((cur) => (m.some((x) => x.id === cur) ? cur : (m[0]?.id ?? '')));
      })
      .catch(reportError);
  }, [providerId, configured]);

  const start = async () => {
    setBusy(true);
    try {
      const job = await withCostConfirm<Job, 'stt.transcribe'>('stt.transcribe', { assetId, providerId, model, language: language || undefined });
      if (job) setJobId(job.id);
    } catch (err) {
      reportError(err, 'Não foi possível iniciar a transcrição');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-4">
      <ProviderNotice capability="stt" />
      <Card title="Transcrever áudio ou vídeo">
        <div className="space-y-3">
          {media.length === 0 ? (
            <p className="text-sm text-muted">Importe um áudio ou vídeo na aba Biblioteca primeiro.</p>
          ) : (
            <Field label="Arquivo">
              <Select value={assetId} onChange={(e) => setAssetId(e.target.value)}>
                {media.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.kind === 'video' ? '🎬 ' : '🎧 '}
                    {a.title} ({formatMs(a.durationMs)})
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Field label="Provedor">
              <Select value={providerId} onChange={(e) => setProviderId(e.target.value)}>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                    {p.configured ? '' : ' (não configurado)'}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Modelo">
              <Select value={model} onChange={(e) => setModel(e.target.value)} disabled={!models.length}>
                {!models.length && <option value="">{configured ? '—' : 'Configure a chave'}</option>}
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Idioma (ISO)">
              <Input value={language} onChange={(e) => setLanguage(e.target.value)} placeholder="pt" maxLength={10} />
            </Field>
          </div>
          <Button variant="primary" loading={busy} disabled={!configured || !assetId || !model} onClick={start} icon={<Captions className="h-4 w-4" />}>
            Transcrever e criar legendas
          </Button>
          <JobInline jobId={jobId} onDone={(j) => j.status === 'succeeded' && j.result?.subtitleAssetId && nav(`/subtitles?id=${String(j.result.subtitleAssetId)}`)} />
        </div>
      </Card>
    </div>
  );
}

function AudioLibrary({ projectId }: { projectId: string }) {
  const toast = useApp((s) => s.toast);
  const { assets, loading, reload, setAssets } = useAssets(projectId, 'audio');
  const importAudio = async () => {
    try {
      const r = await api<{ imported: Asset[]; skipped: Array<{ file: string; reason: string }> }>('assets.import', { projectId, kind: 'audio' });
      if (r.imported.length) toast({ kind: 'success', title: `${r.imported.length} áudio(s) importado(s)` });
      if (r.skipped.length) toast({ kind: 'warn', title: 'Arquivos ignorados', detail: r.skipped.map((s) => `${s.file}: ${s.reason}`).join('\n') });
      void reload();
    } catch (err) {
      reportError(err);
    }
  };
  const remove = async (a: Asset) => {
    if (!(await confirmDialog({ title: 'Excluir áudio', message: `Excluir "${a.title}" do projeto e do disco?`, danger: true, confirmLabel: 'Excluir' }))) return;
    try {
      await api('assets.delete', { id: a.id });
      setAssets((xs) => xs.filter((x) => x.id !== a.id));
    } catch (err) {
      reportError(err);
    }
  };
  if (loading) return <Spinner />;
  return (
    <div className="space-y-3 overflow-y-auto">
      <div className="flex justify-between">
        <p className="text-sm text-muted">Narrações geradas, músicas e efeitos sonoros do projeto. Use apenas trilhas que você tem direito de usar.</p>
        <Button onClick={importAudio} icon={<Upload className="h-4 w-4" />}>
          Importar áudio
        </Button>
      </div>
      {assets.length === 0 ? (
        <Empty icon={<AudioLines className="h-8 w-8" />} title="Nenhum áudio" />
      ) : (
        <ul className="space-y-2">
          {assets.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel px-3 py-2">
              <div className="min-w-48 flex-1">
                <div className="truncate text-sm font-medium">{a.title}</div>
                <div className="flex gap-2 text-[11px] text-faint">
                  <Badge tone={a.origin === 'generated' ? 'accent' : 'neutral'}>{a.origin === 'generated' ? 'IA' : 'importado'}</Badge>
                  {formatMs(a.durationMs)} · {formatBytes(a.sizeBytes)} · {formatDate(a.createdAt)}
                </div>
              </div>
              <audio controls preload="none" src={mediaUrl(a.id)} className="h-9 w-56 xl:w-72" />
              <Button size="icon" variant="ghost" aria-label="Mostrar na pasta" onClick={() => api('assets.reveal', { id: a.id }).catch(reportError)}>
                <FolderOpen className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="ghost" aria-label="Salvar cópia" onClick={() => api<{ saved: string | null }>('assets.exportCopy', { id: a.id }).then((r) => r.saved && toast({ kind: 'success', title: 'Cópia salva' })).catch(reportError)}>
                <Download className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => remove(a)}>
                <Trash2 className="h-4 w-4 text-err" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
