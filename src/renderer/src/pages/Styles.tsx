import { FilteredEmpty } from '../components/common';
import { useShallow } from 'zustand/react/shallow';
import { useMemo, useState } from 'react';
import { Palette, Copy, Trash2, Download, Upload, Lock, Save, CheckCircle2, Plus } from 'lucide-react';
import type { Project, StyleCategory, StylePreset, StylePresetData } from '@shared/types';
import { CAMERA_FX, STYLE_CATEGORIES } from '@shared/types';
import { api } from '../lib/api';
import { useStyles, CAMERA_FX_LABEL, STYLE_CATEGORY_LABEL } from '../lib/hooks';
import { useApp, useCurrentProject, reportError } from '../store/app';
import { Badge, Button, Card, Field, Input, PageHeader, Select, Spinner, Textarea, cx } from '../components/ui';
import { CaptionPreview, TextStyleEditor } from '../components/TextStyleEditor';
import { confirmDialog } from '../components/dialogs';

type Draft = { id?: string; name: string; category: StyleCategory; description: string; data: StylePresetData };

export function StylesPage() {
  const { data: styles, loading, reload } = useStyles();
  const project = useCurrentProject();
  const { refreshProjects, toast } = useApp(useShallow((s) => ({ refreshProjects: s.refreshProjects, toast: s.toast })));
  const [filter, setFilter] = useState<StyleCategory | 'all'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const visible = useMemo(() => styles.filter((s) => filter === 'all' || s.category === filter), [styles, filter]);
  const selected = styles.find((s) => s.id === selectedId) ?? null;
  const select = (s: StylePreset) => {
    setSelectedId(s.id);
    setDraft({ id: s.id, name: s.name, category: s.category, description: s.description, data: structuredClone(s.data) });
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const s = await api<StylePreset>('styles.save', draft);
      await reload();
      select(s);
      toast({ kind: 'success', title: 'Estilo salvo' });
    } catch (err) {
      reportError(err);
    } finally {
      setSaving(false);
    }
  };
  const duplicate = async (s: StylePreset) => {
    try {
      const c = await api<StylePreset>('styles.duplicate', { id: s.id });
      await reload();
      select(c);
    } catch (err) {
      reportError(err);
    }
  };
  const remove = async (s: StylePreset) => {
    if (!(await confirmDialog({ title: 'Excluir estilo', message: `Excluir o estilo "${s.name}"? Projetos e cenas que o usam voltam ao padrão.`, danger: true, confirmLabel: 'Excluir' }))) return;
    try {
      await api('styles.delete', { id: s.id });
      setSelectedId(null);
      setDraft(null);
      await reload();
    } catch (err) {
      reportError(err);
    }
  };
  const applyToProject = async (s: StylePreset) => {
    if (!project) return;
    try {
      await api<Project>('projects.update', { id: project.id, patch: { styleId: s.id } });
      await refreshProjects();
      toast({ kind: 'success', title: `“${s.name}” é o estilo do projeto`, detail: 'Aplicado aos novos prompts de imagem, legendas e acabamento do render.' });
    } catch (err) {
      reportError(err);
    }
  };
  const exportStyles = async (ids: string[]) => {
    try {
      const r = await api<{ saved: string | null }>('styles.export', { ids });
      if (r.saved) toast({ kind: 'success', title: 'Estilos exportados', detail: r.saved });
    } catch (err) {
      reportError(err);
    }
  };
  const importStyles = async () => {
    try {
      const r = await api<{ imported: number }>('styles.import');
      if (r.imported) {
        toast({ kind: 'success', title: `${r.imported} estilo(s) importado(s)` });
        await reload();
      }
    } catch (err) {
      reportError(err);
    }
  };
  const newStyle = () => {
    const baseStyle = styles[0];
    if (!baseStyle) return;
    setSelectedId(null);
    setDraft({ name: 'Meu estilo', category: 'custom', description: '', data: structuredClone(baseStyle.data) });
  };

  if (loading) return <Spinner />;
  const readOnly = !!selected?.builtin;
  const setData = <K extends keyof StylePresetData>(k: K, v: StylePresetData[K]) => draft && setDraft({ ...draft, data: { ...draft.data, [k]: v } });
  const setFinish = (k: keyof StylePresetData['finish'], v: number) => draft && setDraft({ ...draft, data: { ...draft.data, finish: { ...draft.data.finish, [k]: v } } });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        icon={<Palette className="h-5 w-5" />}
        title="Estilos visuais"
        subtitle="Documentário, cartoon, 3D, anime, aquarela, pixel art e os seus próprios — aplicados a prompts, legendas e acabamento"
        actions={
          <>
            <Button onClick={importStyles} icon={<Upload className="h-4 w-4" />}>
              Importar JSON
            </Button>
            <Button onClick={() => exportStyles(styles.filter((s) => !s.builtin).map((s) => s.id))} disabled={!styles.some((s) => !s.builtin)} icon={<Download className="h-4 w-4" />}>
              Exportar meus estilos
            </Button>
            <Button variant="primary" onClick={newStyle} icon={<Plus className="h-4 w-4" />}>
              Novo estilo
            </Button>
          </>
        }
      />
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(['all', ...STYLE_CATEGORIES] as const).map((c) => (
          <button key={c} type="button" aria-pressed={filter === c} onClick={() => setFilter(c)} className={cx('rounded-full border px-3 py-1 text-xs', filter === c ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-fg')}>
            {c === 'all' ? 'Todos' : STYLE_CATEGORY_LABEL[c]}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 gap-4">
        <div className="grid min-w-0 flex-1 auto-rows-min grid-cols-1 gap-3 overflow-y-auto pr-1 min-[1180px]:grid-cols-2 2xl:grid-cols-3">
          {visible.length === 0 && (
            <div className="col-span-full">
              <FilteredEmpty onClear={() => setFilter('all')} />
            </div>
          )}
          {visible.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => select(s)}
              className={cx('flex gap-3 rounded-xl border bg-panel p-3 text-left transition', s.id === selectedId ? 'border-accent' : 'border-line hover:border-accent/50')}
            >
              <CaptionPreview style={s.data.textStyle} text="Em *1947* tudo mudou" className="w-20 shrink-0" background={previewBg(s)} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-medium">{s.name}</span>
                  {s.builtin && <Lock className="h-3 w-3 shrink-0 text-faint" aria-label="Estilo de fábrica" />}
                  {project?.styleId === s.id && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-ok" aria-label="Estilo do projeto" />}
                </div>
                <Badge className="mt-1">{STYLE_CATEGORY_LABEL[s.category]}</Badge>
                <p className="mt-1.5 line-clamp-3 text-xs text-muted">{s.description}</p>
              </div>
            </button>
          ))}
        </div>
        {draft && (
          <aside className="w-80 shrink-0 overflow-y-auto xl:w-[26rem]">
            <Card
              title={draft.id ? (readOnly ? 'Estilo de fábrica' : 'Editar estilo') : 'Novo estilo'}
              actions={
                selected && (
                  <>
                    <Button size="sm" onClick={() => duplicate(selected)} icon={<Copy className="h-3.5 w-3.5" />}>
                      Duplicar
                    </Button>
                    {!selected.builtin && <Button size="sm" variant="danger" aria-label="Excluir" onClick={() => remove(selected)} icon={<Trash2 className="h-3.5 w-3.5" />} />}
                  </>
                )
              }
            >
              {readOnly && <p className="mb-3 rounded-lg bg-panel-2 p-2.5 text-xs text-muted">Estilos de fábrica são protegidos. Use “Duplicar” para criar uma versão editável.</p>}
              <fieldset disabled={readOnly} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Nome">
                    <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                  </Field>
                  <Field label="Categoria">
                    <Select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as StyleCategory })}>
                      {STYLE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {STYLE_CATEGORY_LABEL[c]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <Field label="Descrição">
                  <Textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} rows={2} />
                </Field>
                <Field label="Sufixo do prompt (inglês — vai depois da cena)">
                  <Textarea value={draft.data.promptSuffix} onChange={(e) => setData('promptSuffix', e.target.value)} rows={3} className="font-mono text-xs" />
                </Field>
                <Field label="Prompt negativo">
                  <Textarea value={draft.data.negativePrompt} onChange={(e) => setData('negativePrompt', e.target.value)} rows={2} className="font-mono text-xs" />
                </Field>
                <Field label="Paleta / grade de cor">
                  <Input value={draft.data.palette} onChange={(e) => setData('palette', e.target.value)} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Movimento de câmera padrão">
                    <Select value={draft.data.defaultCameraFx} onChange={(e) => setData('defaultCameraFx', e.target.value as StylePresetData['defaultCameraFx'])}>
                      {CAMERA_FX.map((f) => (
                        <option key={f} value={f}>
                          {CAMERA_FX_LABEL[f]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Legendas">
                    <Select value={draft.data.captionStyle} onChange={(e) => setData('captionStyle', e.target.value as StylePresetData['captionStyle'])}>
                      <option value="word_by_word">Palavra por palavra</option>
                      <option value="sentence">Por frase</option>
                      <option value="none">Sem legenda</option>
                    </Select>
                  </Field>
                </div>
                <div>
                  <div className="mb-2 text-xs font-medium text-muted">Acabamento no render (FFmpeg)</div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                    {(
                      [
                        ['grain', 'Grão', 0, 1, 0.05],
                        ['vignette', 'Vinheta', 0, 1, 0.05],
                        ['saturation', 'Saturação', 0, 2, 0.05],
                        ['contrast', 'Contraste', 0.5, 2, 0.05],
                        ['warmth', 'Temperatura', -1, 1, 0.05],
                      ] as const
                    ).map(([k, label, min, max, step]) => (
                      <label key={k} className="flex flex-col gap-1 text-xs text-muted">
                        <span className="flex justify-between">
                          {label} <span className="tabular-nums">{draft.data.finish[k].toFixed(2)}</span>
                        </span>
                        <input type="range" min={min} max={max} step={step} value={draft.data.finish[k]} onChange={(e) => setFinish(k, Number(e.target.value))} className="accent-[var(--c-accent)]" />
                      </label>
                    ))}
                  </div>
                </div>
              </fieldset>
              <div className="mt-4 border-t border-line pt-3">
                <div className="mb-2 text-xs font-medium text-muted">Texto e legenda</div>
                <div className="flex gap-3">
                  <CaptionPreview style={draft.data.textStyle} text="O que aconteceu em *1947*?" className="w-28 shrink-0" background={previewBg({ data: draft.data })} />
                  <div className="min-w-0 flex-1">
                    <TextStyleEditor value={draft.data.textStyle} onChange={(v) => setData('textStyle', v)} disabled={readOnly} />
                  </div>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                {selected && project && (
                  <Button onClick={() => applyToProject(selected)} disabled={project.styleId === selected.id} icon={<CheckCircle2 className="h-4 w-4" />}>
                    {project.styleId === selected.id ? 'Estilo do projeto' : 'Usar no projeto'}
                  </Button>
                )}
                {selected && <Button onClick={() => exportStyles([selected.id])} icon={<Download className="h-4 w-4" />}>Exportar</Button>}
                {!readOnly && (
                  <Button variant="primary" loading={saving} disabled={!draft.name.trim()} onClick={save} icon={<Save className="h-4 w-4" />}>
                    Salvar
                  </Button>
                )}
              </div>
            </Card>
          </aside>
        )}
      </div>
    </div>
  );
}

/** Fundo ilustrativo para a miniatura, a partir do acabamento do estilo (não é uma imagem gerada). */
function previewBg(s: { data: StylePresetData }): string {
  const w = s.data.finish.warmth;
  const sat = s.data.finish.saturation;
  const a = `hsl(${200 - w * 60} ${Math.round(35 * sat)}% 22%)`;
  const b = `hsl(${30 + w * 10} ${Math.round(45 * sat)}% ${Math.round(18 * s.data.finish.contrast)}%)`;
  return `linear-gradient(160deg, ${a}, ${b})`;
}
