import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { Image as ImageIcon, Wand2, Star, Trash2, FolderOpen, Download, Upload, Info, RefreshCw, ImagePlus, X } from 'lucide-react';
import type { Asset, Character, Job, ModelInfo } from '@shared/types';
import { api, formatDate, mediaUrl } from '../lib/api';
import { withCostConfirm } from '../lib/actions';
import { useLoad, useStyles } from '../lib/hooks';
import { useApp, useCurrentProject, reportError } from '../store/app';
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, cx } from '../components/ui';
import { JobInline, MediaThumb, ProjectGate, ProviderNotice, useAssets, FilteredEmpty } from '../components/common';
import { AssetPicker } from '../components/AssetPicker';
import { confirmDialog } from '../components/dialogs';

interface Prefill {
  prompt?: string;
  negativePrompt?: string;
  styleId?: string | null;
  characterIds?: string[];
  label?: string;
}

function sizeOptions(providerId: string, model: string): Array<{ value: string; label: string }> {
  if (providerId !== 'openai') return [];
  if (model === 'dall-e-3') return [{ value: '1024x1792', label: '1024×1792 (vertical)' }, { value: '1792x1024', label: '1792×1024 (horizontal)' }, { value: '1024x1024', label: '1024×1024' }];
  if (model === 'dall-e-2') return [{ value: '1024x1024', label: '1024×1024' }, { value: '512x512', label: '512×512' }, { value: '256x256', label: '256×256' }];
  return [{ value: '1024x1536', label: '1024×1536 (vertical)' }, { value: '1536x1024', label: '1536×1024 (horizontal)' }, { value: '1024x1024', label: '1024×1024' }, { value: 'auto', label: 'Automático' }];
}
function qualityOptions(providerId: string, model: string): string[] {
  if (providerId !== 'openai') return [];
  if (model === 'dall-e-3') return ['standard', 'hd'];
  if (model === 'dall-e-2') return [];
  return ['auto', 'low', 'medium', 'high'];
}
const GEMINI_RATIOS = ['9:16', '16:9', '1:1', '3:4', '4:3'];

export function ImagesPage() {
  return <ProjectGate>{(projectId) => <ImagesWorkspace projectId={projectId} />}</ProjectGate>;
}

function ImagesWorkspace({ projectId }: { projectId: string }) {
  const project = useCurrentProject()!;
  const prefill = (useLocation().state ?? {}) as Prefill;
  const allProviders = useApp((s) => s.providers);
  const providers = useMemo(() => allProviders.filter((p) => p.kind.includes('image')), [allProviders]);
  const toast = useApp((s) => s.toast);
  const { data: styles } = useStyles();
  const { data: characters } = useLoad(() => api<Character[]>('characters.list', { projectId }), [projectId], [] as Character[]);
  const { assets, loading, reload, setAssets } = useAssets(projectId, 'image');

  const [providerId, setProviderId] = useState(() => providers.find((p) => p.configured)?.id ?? providers[0]?.id ?? 'openai');
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [caps, setCaps] = useState({ supportsNegativePrompt: false, supportsReferences: false });
  const [model, setModel] = useState('');
  const [loadingModels, setLoadingModels] = useState(false);
  const [prompt, setPrompt] = useState(prefill.prompt ?? '');
  const [negative, setNegative] = useState(prefill.negativePrompt ?? '');
  const [styleId, setStyleId] = useState<string>(prefill.styleId ?? project.styleId ?? '');
  const [charIds, setCharIds] = useState<string[]>(prefill.characterIds ?? []);
  const [refIds, setRefIds] = useState<string[]>([]);
  const [size, setSize] = useState('');
  const [quality, setQuality] = useState('');
  const [ratio, setRatio] = useState<string>(project.aspectRatio === '4:5' ? '3:4' : project.aspectRatio);
  const [n, setN] = useState(1);
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickRefs, setPickRefs] = useState(false);
  const [detail, setDetail] = useState<Asset | null>(null);
  const [filter, setFilter] = useState<'all' | 'generated' | 'imported' | 'favorite'>('all');
  const configured = providers.find((p) => p.id === providerId)?.configured ?? false;

  const loadModels = async () => {
    if (!configured) {
      setModels([]);
      return;
    }
    setLoadingModels(true);
    try {
      const r = await api<{ models: ModelInfo[]; supportsNegativePrompt: boolean; supportsReferences: boolean }>('images.models', { providerId });
      setModels(r.models);
      setCaps({ supportsNegativePrompt: r.supportsNegativePrompt, supportsReferences: r.supportsReferences });
      setModel((m) => (r.models.some((x) => x.id === m) ? m : (r.models[0]?.id ?? '')));
    } catch (err) {
      reportError(err, 'Não foi possível listar os modelos de imagem');
    } finally {
      setLoadingModels(false);
    }
  };
  useEffect(() => {
    void loadModels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providerId, configured]);

  useEffect(() => {
    const so = sizeOptions(providerId, model);
    const portrait = project.aspectRatio === '9:16' || project.aspectRatio === '4:5';
    setSize(so.length ? (so.find((o) => (portrait ? o.label.includes('vertical') : project.aspectRatio === '16:9' ? o.label.includes('horizontal') : o.value === '1024x1024'))?.value ?? so[0]!.value) : '');
    const qo = qualityOptions(providerId, model);
    setQuality(qo.includes('high') ? 'high' : (qo[0] ?? ''));
  }, [providerId, model, project.aspectRatio]);

  const generate = async () => {
    setBusy(true);
    try {
      const job = await withCostConfirm<Job, 'images.generate'>('images.generate', {
        projectId,
        providerId,
        model,
        prompt: prompt.trim(),
        negativePrompt: negative.trim() || undefined,
        size: size || undefined,
        quality: quality || undefined,
        aspectRatio: providerId === 'gemini' ? ratio : undefined,
        n,
        characterIds: charIds,
        referenceAssetIds: refIds,
        styleId: styleId || null,
      });
      if (job) setJobId(job.id);
    } catch (err) {
      reportError(err, 'Não foi possível iniciar a geração');
    } finally {
      setBusy(false);
    }
  };

  const update = async (a: Asset, patch: { title?: string; favorite?: boolean }) => {
    try {
      const u = await api<Asset>('assets.update', { id: a.id, patch });
      setAssets((xs) => xs.map((x) => (x.id === u.id ? u : x)));
      if (detail?.id === u.id) setDetail(u);
    } catch (err) {
      reportError(err);
    }
  };
  const remove = async (a: Asset) => {
    if (!(await confirmDialog({ title: 'Excluir imagem', message: `Excluir "${a.title}" do projeto e do disco? Esta ação não pode ser desfeita.`, danger: true, confirmLabel: 'Excluir' }))) return;
    try {
      await api('assets.delete', { id: a.id });
      setAssets((xs) => xs.filter((x) => x.id !== a.id));
      setDetail(null);
    } catch (err) {
      reportError(err);
    }
  };
  const importImages = async () => {
    try {
      const r = await api<{ imported: Asset[]; skipped: Array<{ file: string; reason: string }> }>('assets.import', { projectId, kind: 'image' });
      if (r.imported.length) toast({ kind: 'success', title: `${r.imported.length} imagem(ns) importada(s)` });
      if (r.skipped.length) toast({ kind: 'warn', title: `${r.skipped.length} arquivo(s) ignorado(s)`, detail: r.skipped.map((s) => `${s.file}: ${s.reason}`).join('\n') });
      void reload();
    } catch (err) {
      reportError(err);
    }
  };

  const visible = assets.filter((a) => (filter === 'all' ? true : filter === 'favorite' ? a.favorite : a.origin === filter));
  const so = sizeOptions(providerId, model);
  const qo = qualityOptions(providerId, model);
  const activeStyle = styles.find((s) => s.id === styleId);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        icon={<ImageIcon className="h-5 w-5" />}
        title="Imagens"
        subtitle={prefill.label ? `Gerando para: ${prefill.label}` : 'Gere com OpenAI ou Gemini, ou importe as suas'}
        actions={
          <Button onClick={importImages} icon={<Upload className="h-4 w-4" />}>
            Importar imagens
          </Button>
        }
      />
      <ProviderNotice capability="image" />
      <div className="flex min-h-0 flex-1 gap-4">
        <aside className="w-80 shrink-0 overflow-y-auto xl:w-[24rem]">
          <Card title="Gerar imagem">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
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
                  <div className="flex gap-1">
                    <Select value={model} onChange={(e) => setModel(e.target.value)} disabled={!configured || loadingModels}>
                      {!models.length && <option value="">{configured ? (loadingModels ? 'Carregando…' : 'Nenhum modelo') : 'Configure a chave'}</option>}
                      {models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </Select>
                    <Button size="icon" variant="ghost" aria-label="Atualizar modelos" onClick={loadModels} disabled={!configured}>
                      <RefreshCw className={cx('h-4 w-4', loadingModels && 'animate-spin')} />
                    </Button>
                  </div>
                </Field>
              </div>
              <Field label="Prompt (descreva a cena primeiro)">
                <Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={5} placeholder="A crowded 1940s train station at dawn, steam rising, travelers with suitcases…" />
              </Field>
              <Field label={caps.supportsNegativePrompt ? 'Prompt negativo' : 'Evitar (incorporado ao prompt neste provedor)'}>
                <Input value={negative} onChange={(e) => setNegative(e.target.value)} placeholder="text, watermark, deformed hands" />
              </Field>
              <Field label="Estilo visual" hint={activeStyle ? `Acrescenta: “${activeStyle.data.promptSuffix.slice(0, 90)}…”` : 'Sem sufixo de estilo.'}>
                <Select value={styleId} onChange={(e) => setStyleId(e.target.value)}>
                  <option value="">Sem estilo</option>
                  {styles.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.id === project.styleId ? ' (projeto)' : ''}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="grid grid-cols-3 gap-2">
                {so.length > 0 && (
                  <Field label="Tamanho" className="col-span-2">
                    <Select value={size} onChange={(e) => setSize(e.target.value)}>
                      {so.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
                {providerId === 'gemini' && (
                  <Field label="Proporção" className="col-span-2">
                    <Select value={ratio} onChange={(e) => setRatio(e.target.value)}>
                      {GEMINI_RATIOS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
                <Field label="Quantidade">
                  <Select value={n} onChange={(e) => setN(Number(e.target.value))}>
                    {[1, 2, 3, 4].map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </Select>
                </Field>
                {qo.length > 0 && (
                  <Field label="Qualidade" className="col-span-3">
                    <Select value={quality} onChange={(e) => setQuality(e.target.value)}>
                      {qo.map((q) => (
                        <option key={q} value={q}>
                          {q}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
              </div>
              {characters.length > 0 && (
                <div>
                  <div className="mb-1.5 text-xs font-medium text-muted">Personagens (descrição fixa + referências)</div>
                  <div className="flex flex-wrap gap-1.5">
                    {characters.map((c) => {
                      const on = charIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setCharIds(on ? charIds.filter((x) => x !== c.id) : [...charIds, c.id].slice(0, 10))}
                          className={cx('rounded-full border px-2.5 py-1 text-xs', on ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-fg')}
                        >
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {caps.supportsReferences && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-muted">
                    Imagens de referência
                    <Button size="sm" variant="ghost" onClick={() => setPickRefs(true)} icon={<ImagePlus className="h-3.5 w-3.5" />}>
                      Escolher
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {refIds.map((id) => {
                      const a = assets.find((x) => x.id === id);
                      return (
                        a && (
                          <div key={id} className="group relative h-14 w-14 overflow-hidden rounded-md border border-line">
                            <MediaThumb asset={a} />
                            <button type="button" aria-label="Remover" className="absolute right-0.5 top-0.5 rounded bg-black/60 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => setRefIds(refIds.filter((x) => x !== id))}>
                              <X className="h-3 w-3 text-white" />
                            </button>
                          </div>
                        )
                      );
                    })}
                  </div>
                </div>
              )}
              <Button variant="primary" className="w-full justify-center" loading={busy} disabled={!configured || !model || !prompt.trim()} onClick={generate} icon={<Wand2 className="h-4 w-4" />}>
                Gerar {n > 1 ? `${n} imagens` : 'imagem'}
              </Button>
              <JobInline
                jobId={jobId}
                onDone={(j) => {
                  if (j.status === 'succeeded') void reload();
                  const notes = (j.result?.notes as string[] | undefined) ?? [];
                  if (notes.length) toast({ kind: 'info', title: 'Observações do provedor', detail: notes.join('\n') });
                }}
              />
            </div>
          </Card>
        </aside>
        <section className="flex min-w-0 flex-1 flex-col">
          <div className="mb-3 flex items-center gap-2">
            {(['all', 'generated', 'imported', 'favorite'] as const).map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cx('rounded-full border px-3 py-1 text-xs', filter === f ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-fg')}>
                {{ all: 'Todas', generated: 'Geradas', imported: 'Importadas', favorite: 'Favoritas' }[f]}
              </button>
            ))}
            <span className="ml-auto text-xs text-muted">{visible.length} imagem(ns)</span>
          </div>
          <div className="@container min-h-0 flex-1 overflow-y-auto">
            {loading ? (
              <Spinner />
            ) : visible.length === 0 && filter !== 'all' ? (
              <FilteredEmpty onClear={() => setFilter('all')} />
            ) : visible.length === 0 ? (
              <Empty icon={<ImageIcon className="h-8 w-8" />} title="Nenhuma imagem">
                Gere imagens com o painel ao lado ou importe arquivos do seu computador.
              </Empty>
            ) : (
              <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @5xl:grid-cols-5">
                {visible.map((a) => (
                  <div key={a.id} className="group relative overflow-hidden rounded-xl border border-line bg-panel">
                    <button type="button" className="block aspect-[3/4] w-full" onClick={() => setDetail(a)} aria-label={`Abrir ${a.title}`}>
                      <MediaThumb asset={a} />
                    </button>
                    <div className="flex items-center gap-1 px-2 py-1.5">
                      <span className="flex-1 truncate text-xs" title={a.title}>
                        {a.title}
                      </span>
                      <button type="button" aria-label={a.favorite ? 'Remover dos favoritos' : 'Favoritar'} onClick={() => update(a, { favorite: !a.favorite })}>
                        <Star className={cx('h-3.5 w-3.5', a.favorite ? 'fill-warn text-warn' : 'text-faint hover:text-fg')} />
                      </button>
                    </div>
                    {a.origin === 'generated' && <Badge tone="accent" className="absolute left-2 top-2">IA</Badge>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {pickRefs && <AssetPicker assets={assets} selected={refIds} max={6} onClose={() => setPickRefs(false)} onConfirm={(ids) => { setRefIds(ids); setPickRefs(false); }} />}
      {detail && (
        <Modal open onClose={() => setDetail(null)} title={detail.title} width="max-w-4xl">
          <div className="flex gap-4">
            <img src={mediaUrl(detail.id)} alt={detail.title} className="max-h-[70vh] max-w-[55%] rounded-lg object-contain" />
            <div className="min-w-0 flex-1 space-y-3 text-sm">
              <Field label="Título">
                <Input defaultValue={detail.title} onBlur={(e) => e.target.value.trim() && e.target.value !== detail.title && update(detail, { title: e.target.value.trim() })} />
              </Field>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <dt className="text-muted">Origem</dt>
                <dd>{detail.origin === 'generated' ? 'Gerada por IA' : 'Importada'}</dd>
                <dt className="text-muted">Dimensões</dt>
                <dd>{detail.width && detail.height ? `${detail.width}×${detail.height}` : '—'}</dd>
                <dt className="text-muted">Criada em</dt>
                <dd>{formatDate(detail.createdAt)}</dd>
                {detail.generation && (
                  <>
                    <dt className="text-muted">Provedor / modelo</dt>
                    <dd>
                      {detail.generation.providerId} · {detail.generation.model}
                    </dd>
                  </>
                )}
              </dl>
              {detail.generation?.prompt && (
                <Field label="Prompt usado">
                  <Textarea readOnly value={detail.generation.prompt} rows={6} className="font-mono text-xs" />
                </Field>
              )}
              <div className="flex flex-wrap gap-2">
                {detail.generation?.prompt && (
                  <Button size="sm" onClick={() => { setPrompt(detail.generation?.prompt ?? ''); setDetail(null); }} icon={<Info className="h-3.5 w-3.5" />}>
                    Reusar prompt
                  </Button>
                )}
                {caps.supportsReferences && (
                  <Button size="sm" onClick={() => { setRefIds((r) => (r.includes(detail.id) ? r : [...r, detail.id].slice(0, 6))); setDetail(null); }} icon={<ImagePlus className="h-3.5 w-3.5" />}>
                    Usar como referência
                  </Button>
                )}
                <Button size="sm" onClick={() => api('assets.reveal', { id: detail.id }).catch(reportError)} icon={<FolderOpen className="h-3.5 w-3.5" />}>
                  Mostrar na pasta
                </Button>
                <Button size="sm" onClick={() => api<{ saved: string | null }>('assets.exportCopy', { id: detail.id }).then((r) => r.saved && toast({ kind: 'success', title: 'Cópia salva', detail: r.saved })).catch(reportError)} icon={<Download className="h-3.5 w-3.5" />}>
                  Salvar cópia
                </Button>
                <Button size="sm" variant="danger" onClick={() => remove(detail)} icon={<Trash2 className="h-3.5 w-3.5" />}>
                  Excluir
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
