import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import {
  Clapperboard, Plus, Wand2, Play, Pause, SkipBack, Scissors, Trash2, Undo2, Redo2, Film, Type, Music, Image as ImageIcon, ZoomIn, ZoomOut, Volume2, VolumeX, FolderOpen, Upload,
} from 'lucide-react';
import type { Asset, Clip, Composition, Job, RenderPreset, Track, TextStyle } from '@shared/types';
import { CAMERA_FX } from '@shared/types';
import type { Cue } from '@shared/subtitle-format';
import { api, formatMs, mediaUrl } from '../lib/api';
import { useAutosave, useLoad, useStyles, saveStateLabel, CAMERA_FX_LABEL } from '../lib/hooks';
import { useApp, reportError } from '../store/app';
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, Toggle, cx, NumberField } from '../components/ui';
import { JobInline, MediaThumb, ProjectGate, useAssets } from '../components/common';
import { TextStyleEditor } from '../components/TextStyleEditor';
import { confirmDialog } from '../components/dialogs';

const uid = (p: string) => `${p}${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
const duration = (tracks: Track[]) => tracks.reduce((m, t) => t.clips.reduce((mm, c) => Math.max(mm, c.start + c.duration), m), 0);

export function EditorPage() {
  return <ProjectGate>{(projectId) => <EditorWorkspace key={projectId} projectId={projectId} />}</ProjectGate>;
}

function EditorWorkspace({ projectId }: { projectId: string }) {
  const { data: comps, setData: setComps, loading, reload } = useLoad(() => api<Composition[]>('compositions.list', { projectId }), [projectId], [] as Composition[]);
  const { data: presets } = useLoad(() => api<RenderPreset[]>('render.presets'), [], [] as RenderPreset[]);
  const settings = useApp((s) => s.settings);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [assemble, setAssemble] = useState(false);
  const [creating, setCreating] = useState(false);
  const current = comps.find((c) => c.id === activeId) ?? comps[0] ?? null;

  const create = async (title: string, presetId: string) => {
    try {
      const c = await api<Composition>('compositions.create', { projectId, title, presetId });
      setComps((cs) => [c, ...cs]);
      setActiveId(c.id);
      setCreating(false);
    } catch (err) {
      reportError(err);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        icon={<Clapperboard className="h-5 w-5" />}
        title="Editor de vídeo"
        subtitle="Timeline com imagens, vídeos, textos, narração e trilha — render com FFmpeg"
        actions={
          <>
            {comps.length > 0 && (
              <Select aria-label="Composição" value={current?.id ?? ''} onChange={(e) => setActiveId(e.target.value)} className="w-48 xl:w-60">
                {comps.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            )}
            <Button onClick={() => setCreating(true)} icon={<Plus className="h-4 w-4" />}>
              Nova composição
            </Button>
            <Button variant="primary" onClick={() => setAssemble(true)} icon={<Wand2 className="h-4 w-4" />}>
              Montagem automática
            </Button>
          </>
        }
      />
      {loading ? (
        <Spinner />
      ) : !current ? (
        <Empty icon={<Film className="h-8 w-8" />} title="Nenhuma composição" action={<Button variant="primary" onClick={() => setAssemble(true)}>Montar a partir das imagens e da narração</Button>}>
          A montagem automática distribui as imagens sobre a narração, alterna movimentos de câmera e aplica legendas e estilo. Depois ajuste tudo na timeline.
        </Empty>
      ) : (
        <CompositionEditor
          key={current.id}
          comp={current}
          presets={presets}
          onSaved={(c) => setComps((cs) => cs.map((x) => (x.id === c.id ? c : x)))}
          onDeleted={() => {
            setActiveId(null);
            void reload();
          }}
        />
      )}
      {creating && <NewCompositionModal presets={presets} defaultPreset={settings?.editor.defaultPreset ?? 'tiktok'} onClose={() => setCreating(false)} onCreate={create} />}
      {assemble && (
        <AutoAssembleModal
          projectId={projectId}
          presets={presets}
          defaultPreset={settings?.editor.defaultPreset ?? 'tiktok'}
          onClose={() => setAssemble(false)}
          onDone={(c) => {
            setComps((cs) => [c, ...cs]);
            setActiveId(c.id);
            setAssemble(false);
          }}
        />
      )}
    </div>
  );
}

function NewCompositionModal({ presets, defaultPreset, onClose, onCreate }: { presets: RenderPreset[]; defaultPreset: string; onClose: () => void; onCreate: (t: string, p: string) => void }) {
  const [title, setTitle] = useState('Novo vídeo');
  const [preset, setPreset] = useState(defaultPreset);
  return (
    <Modal
      open
      onClose={onClose}
      title="Nova composição"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!title.trim()} onClick={() => onCreate(title.trim(), preset)}>
            Criar
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Título">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Formato">
          <Select value={preset} onChange={(e) => setPreset(e.target.value)}>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

function AutoAssembleModal({ projectId, presets, defaultPreset, onClose, onDone }: { projectId: string; presets: RenderPreset[]; defaultPreset: string; onClose: () => void; onDone: (c: Composition) => void }) {
  const project = useApp((s) => s.projects.find((p) => p.id === projectId));
  const { data: styles } = useStyles();
  const { assets: images } = useAssets(projectId, 'image');
  const { assets: videos } = useAssets(projectId, 'video');
  const { assets: audios } = useAssets(projectId, 'audio');
  const { assets: subs } = useAssets(projectId, 'subtitle');
  const visual = useMemo(() => [...images, ...videos.filter((v) => v.origin !== 'rendered')], [images, videos]);
  const [title, setTitle] = useState('Vídeo montado');
  const [preset, setPreset] = useState(defaultPreset);
  const [selected, setSelected] = useState<string[]>([]);
  const [narration, setNarration] = useState('');
  const [music, setMusic] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [seconds, setSeconds] = useState(4);
  const [styleId, setStyleId] = useState(project?.styleId ?? '');
  const [busy, setBusy] = useState(false);
  const narr = audios.find((a) => a.id === narration);

  const run = async () => {
    setBusy(true);
    try {
      const c = await api<Composition>('compositions.autoAssemble', {
        projectId,
        title: title.trim(),
        presetId: preset,
        imageAssetIds: selected,
        narrationAssetId: narration || null,
        musicAssetId: music || null,
        subtitleAssetId: subtitle || null,
        secondsPerImage: seconds,
        styleId: styleId || null,
      });
      onDone(c);
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Montagem automática"
      width="max-w-4xl"
      footer={
        <>
          <span className="mr-auto self-center text-xs text-muted">
            {selected.length} imagem(ns){narr?.durationMs ? ` · ≈ ${(narr.durationMs / Math.max(1, selected.length) / 1000).toFixed(1)} s cada` : ''}
          </span>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={busy} disabled={!selected.length || !title.trim()} onClick={run} icon={<Wand2 className="h-4 w-4" />}>
            Montar
          </Button>
        </>
      }
    >
      <div className="grid gap-4 xl:grid-cols-[1fr_18rem]">
        <div>
          <div className="mb-2 flex items-center justify-between text-xs text-muted">
            <span>Clique nas imagens na ordem em que devem aparecer</span>
            <span className="flex gap-2">
              <button type="button" className="hover:text-fg" onClick={() => setSelected(visual.map((a) => a.id))}>
                Todas
              </button>
              <button type="button" className="hover:text-fg" onClick={() => setSelected([])}>
                Limpar
              </button>
            </span>
          </div>
          {visual.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma imagem ou vídeo no projeto.</p>
          ) : (
            <div className="grid max-h-[55vh] grid-cols-4 gap-2 overflow-y-auto">
              {visual.map((a) => {
                const idx = selected.indexOf(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    title={a.title}
                    onClick={() => setSelected(idx >= 0 ? selected.filter((x) => x !== a.id) : [...selected, a.id])}
                    className={cx('relative aspect-[3/4] overflow-hidden rounded-lg border-2', idx >= 0 ? 'border-accent' : 'border-transparent')}
                  >
                    <MediaThumb asset={a} />
                    {idx >= 0 && <Badge tone="accent" className="absolute left-1 top-1">{idx + 1}</Badge>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="space-y-3">
          <Field label="Título">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Formato">
            <Select value={preset} onChange={(e) => setPreset(e.target.value)}>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Narração" hint="As imagens dividem igualmente a duração da narração.">
            <Select value={narration} onChange={(e) => setNarration(e.target.value)}>
              <option value="">Sem narração</option>
              {audios.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title} ({formatMs(a.durationMs)})
                </option>
              ))}
            </Select>
          </Field>
          {!narration && (
            <Field label="Segundos por imagem">
              <NumberField aria-label="Segundos por imagem" decimals={1} min={0.5} max={60} value={seconds} onCommit={(v) => setSeconds(v ?? 4)} />
            </Field>
          )}
          <Field label="Trilha (volume 18%, com fade)">
            <Select value={music} onChange={(e) => setMusic(e.target.value)}>
              <option value="">Sem trilha</option>
              {audios.filter((a) => a.id !== narration).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Legendas">
            <Select value={subtitle} onChange={(e) => setSubtitle(e.target.value)}>
              <option value="">Sem legendas</option>
              {subs.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Estilo visual (câmera, legenda e acabamento)">
            <Select value={styleId} onChange={(e) => setStyleId(e.target.value)}>
              <option value="">Nenhum</option>
              {styles.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------------------------------ */

type Sel = { trackId: string; clipId: string } | null;

function CompositionEditor({ comp, presets, onSaved, onDeleted }: { comp: Composition; presets: RenderPreset[]; onSaved: (c: Composition) => void; onDeleted: () => void }) {
  const projectId = comp.projectId;
  const { data: styles } = useStyles();
  const { assets: allAssets, reload: reloadAssets } = useAssets(projectId);
  const assetMap = useMemo(() => new Map(allAssets.map((a) => [a.id, a])), [allAssets]);
  const [c, setC] = useState(comp);
  const hist = useRef<{ past: Track[][]; future: Track[][] }>({ past: [], future: [] });
  const [, bump] = useState(0);
  const cRef = useRef(c);
  cRef.current = c;
  const [sel, setSel] = useState<Sel>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(60); // px por segundo
  const [cues, setCues] = useState<Cue[]>([]);
  const [renderOpen, setRenderOpen] = useState(false);
  const [binKind, setBinKind] = useState<'image' | 'video' | 'audio'>('image');
  const settings = useApp((s) => s.settings);
  const toast = useApp((s) => s.toast);
  const total = duration(c.tracks);
  const style = styles.find((s) => s.id === c.styleId) ?? null;
  const captionStyle: TextStyle = style?.data.textStyle ?? settings?.editor.defaultTextStyle ?? { fontFamily: 'Inter', fontSize: 64, color: '#FFFFFF', outlineColor: '#000000', outlineWidth: 4, shadow: true, align: 'center', position: 'bottom' };

  const autosave = useAutosave(
    c,
    async (v) => {
      const saved = await api<Composition>('compositions.update', {
        id: v.id,
        patch: { title: v.title.trim() || 'Sem título', presetId: v.presetId, width: v.width, height: v.height, fps: v.fps, background: v.background, tracks: v.tracks, subtitleAssetId: v.subtitleAssetId, styleId: v.styleId },
        autosave: true,
      });
      onSaved(saved);
    },
    1500,
  );

  useEffect(() => {
    if (!c.subtitleAssetId) {
      setCues([]);
      return;
    }
    api<{ cues: Cue[] }>('subtitles.get', { assetId: c.subtitleAssetId })
      .then((d) => setCues(d.cues))
      .catch((err) => {
        setCues([]);
        reportError(err, 'Não foi possível ler a legenda vinculada');
      });
  }, [c.subtitleAssetId]);

  /* ---- edição com desfazer/refazer ---- */
  const setTracks = useCallback((fn: (t: Track[]) => Track[]) => {
    const prev = cRef.current;
    hist.current = { past: [...hist.current.past.slice(-79), prev.tracks], future: [] };
    const next = { ...prev, tracks: fn(prev.tracks) };
    cRef.current = next;
    setC(next);
    bump((n) => n + 1);
  }, []);
  const undo = useCallback(() => {
    const prev = hist.current.past[hist.current.past.length - 1];
    if (!prev) return;
    const cur = cRef.current;
    hist.current = { past: hist.current.past.slice(0, -1), future: [cur.tracks, ...hist.current.future] };
    setC({ ...cur, tracks: prev });
    bump((n) => n + 1);
  }, []);
  const redo = useCallback(() => {
    const next = hist.current.future[0];
    if (!next) return;
    const cur = cRef.current;
    hist.current = { past: [...hist.current.past, cur.tracks], future: hist.current.future.slice(1) };
    setC({ ...cur, tracks: next });
    bump((n) => n + 1);
  }, []);
  const updateClip = (trackId: string, clipId: string, patch: Partial<Clip>) =>
    setTracks((ts) => ts.map((t) => (t.id !== trackId ? t : { ...t, clips: t.clips.map((cl) => (cl.id === clipId ? { ...cl, ...patch } : cl)) })));
  const removeSelected = useCallback(() => {
    if (!sel) return;
    setTracks((ts) => ts.map((t) => (t.id !== sel.trackId ? t : { ...t, clips: t.clips.filter((cl) => cl.id !== sel.clipId) })));
    setSel(null);
  }, [sel, setTracks]);
  const splitSelected = useCallback(() => {
    if (!sel) return;
    setTracks((ts) =>
      ts.map((t) => {
        if (t.id !== sel.trackId) return t;
        const cl = t.clips.find((x) => x.id === sel.clipId);
        if (!cl || time <= cl.start + 100 || time >= cl.start + cl.duration - 100) return t;
        const left = time - cl.start;
        const a: Clip = { ...cl, duration: left, fadeOutMs: 0 };
        const b: Clip = { ...cl, id: uid('clp_'), start: time, duration: cl.duration - left, inPoint: cl.inPoint + left, fadeInMs: 0 };
        return { ...t, clips: t.clips.flatMap((x) => (x.id === cl.id ? [a, b] : [x])) };
      }),
    );
  }, [sel, time, setTracks]);

  const addAsset = (a: Asset) => {
    const kind = a.kind === 'audio' ? 'audio' : 'video';
    setTracks((ts) => {
      const idx = kind === 'audio' ? ts.findIndex((t) => t.kind === 'audio') : ts.findIndex((t) => t.kind === 'video');
      if (idx < 0) return [...ts, { id: uid('trk_'), kind, name: kind === 'audio' ? 'Áudio' : 'Vídeo', muted: false, clips: [newClip(a, 0)] }];
      const t = ts[idx]!;
      const end = t.clips.reduce((m, x) => Math.max(m, x.start + x.duration), 0);
      return ts.map((x, i) => (i === idx ? { ...x, clips: [...x.clips, newClip(a, end)] } : x));
    });
  };
  const newClip = (a: Asset, start: number): Clip => ({
    id: uid('clp_'),
    assetId: a.id,
    start,
    duration: a.kind === 'image' ? 4000 : Math.max(500, a.durationMs ?? 4000),
    inPoint: 0,
    volume: 1,
    fadeInMs: 0,
    fadeOutMs: 0,
    cameraFx: a.kind === 'image' ? (style?.data.defaultCameraFx ?? 'zoom_in') : undefined,
  });
  const addText = () =>
    setTracks((ts) => {
      const idx = ts.findIndex((t) => t.kind === 'text');
      const clip: Clip = { id: uid('clp_'), assetId: null, text: 'Seu texto', textStyle: { ...captionStyle, position: 'top' }, start: time, duration: 3000, inPoint: 0, volume: 1, fadeInMs: 200, fadeOutMs: 200 };
      if (idx < 0) return [...ts, { id: uid('trk_'), kind: 'text', name: 'Textos', muted: false, clips: [clip] }];
      return ts.map((t, i) => (i === idx ? { ...t, clips: [...t.clips, clip] } : t));
    });
  const addTrack = (kind: Track['kind']) => setTracks((ts) => [...ts, { id: uid('trk_'), kind, name: `${kind === 'video' ? 'Vídeo' : kind === 'audio' ? 'Áudio' : 'Textos'} ${ts.filter((t) => t.kind === kind).length + 1}`, muted: false, clips: [] }]);

  /* ---- reprodução ---- */
  const raf = useRef<number | null>(null);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now: number) => {
      setTime((t) => {
        const nt = t + (now - last);
        if (nt >= total) {
          setPlaying(false);
          return total;
        }
        return nt;
      });
      last = now;
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [playing, total]);

  /* ---- atalhos ---- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) removeSelected();
      else if (e.key.toLowerCase() === 's' && !e.ctrlKey) splitSelected();
      else if (e.ctrlKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      } else if (e.ctrlKey && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        redo();
      } else if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void autosave.flush();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sel, removeSelected, splitSelected, undo, redo, autosave]);

  const selectedClip = sel ? c.tracks.find((t) => t.id === sel.trackId)?.clips.find((x) => x.id === sel.clipId) ?? null : null;
  const selectedTrack = sel ? (c.tracks.find((t) => t.id === sel.trackId) ?? null) : null;

  const remove = async () => {
    if (!(await confirmDialog({ title: 'Excluir composição', message: `Excluir "${c.title}"? Os arquivos de mídia e vídeos já renderizados continuam na biblioteca.`, danger: true, confirmLabel: 'Excluir' }))) return;
    try {
      await api('compositions.delete', { id: c.id });
      onDeleted();
    } catch (err) {
      reportError(err);
    }
  };
  const importMedia = async () => {
    try {
      const r = await api<{ imported: Asset[]; skipped: Array<{ file: string; reason: string }> }>('assets.import', { projectId, kind: 'media' });
      if (r.imported.length) toast({ kind: 'success', title: `${r.imported.length} arquivo(s) importado(s)` });
      if (r.skipped.length) toast({ kind: 'warn', title: `${r.skipped.length} arquivo(s) ignorado(s)`, detail: r.skipped.map((s) => `${s.file}: ${s.reason}`).join('\n') });
      void reloadAssets();
    } catch (err) {
      reportError(err);
    }
  };

  const bin = allAssets.filter((a) => a.kind === binKind);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Barra */}
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Título" value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} className="w-56 font-medium" />
        <Select
          aria-label="Formato"
          value={c.presetId}
          onChange={(e) => {
            const p = presets.find((x) => x.id === e.target.value);
            if (p) setC({ ...c, presetId: p.id, width: p.width, height: p.height, fps: p.fps });
          }}
          className="w-64"
        >
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>
        <span className="text-xs text-faint">{saveStateLabel(autosave.state)}</span>
        <div className="ml-auto flex gap-1.5">
          <Button size="icon" variant="ghost" aria-label="Desfazer (Ctrl+Z)" title="Desfazer (Ctrl+Z)" onClick={undo} disabled={!hist.current.past.length}>
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" aria-label="Refazer (Ctrl+Y)" title="Refazer (Ctrl+Y)" onClick={redo} disabled={!hist.current.future.length}>
            <Redo2 className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="danger" aria-label="Excluir composição" onClick={remove} icon={<Trash2 className="h-3.5 w-3.5" />} />
          <Button
            variant="primary"
            onClick={async () => {
              await autosave.flush();
              setRenderOpen(true);
            }}
            disabled={total <= 0}
            icon={<Film className="h-4 w-4" />}
          >
            Renderizar
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-3">
        {/* Mídias */}
        <Card title="Mídias" className="flex w-48 shrink-0 flex-col xl:w-60" padded={false} actions={<Button size="icon" variant="ghost" aria-label="Importar" onClick={importMedia}><Upload className="h-4 w-4" /></Button>}>
          <div className="flex gap-1 p-2">
            {(['image', 'video', 'audio'] as const).map((k) => (
              <button key={k} type="button" onClick={() => setBinKind(k)} className={cx('flex-1 rounded-md py-1 text-xs', binKind === k ? 'bg-elev text-fg' : 'text-muted hover:text-fg')}>
                {{ image: 'Imagens', video: 'Vídeos', audio: 'Áudios' }[k]}
              </button>
            ))}
          </div>
          <div className="max-h-[calc(100vh-24rem)] overflow-y-auto p-2 pt-0">
            {bin.length === 0 && <p className="p-2 text-xs text-muted">Nada aqui. Gere ou importe.</p>}
            <div className={cx(binKind === 'audio' ? 'space-y-1' : 'grid grid-cols-2 gap-1.5')}>
              {bin.map((a) =>
                binKind === 'audio' ? (
                  <button key={a.id} type="button" onClick={() => addAsset(a)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-panel-2" title="Adicionar à timeline">
                    <Music className="h-3.5 w-3.5 shrink-0 text-faint" />
                    <span className="flex-1 truncate">{a.title}</span>
                    <span className="text-faint">{formatMs(a.durationMs)}</span>
                  </button>
                ) : (
                  <button key={a.id} type="button" onClick={() => addAsset(a)} className="relative aspect-[3/4] overflow-hidden rounded-md border border-line hover:border-accent" title={`Adicionar “${a.title}” ao fim da faixa`}>
                    <MediaThumb asset={a} />
                  </button>
                ),
              )}
            </div>
          </div>
        </Card>

        {/* Prévia */}
        <div className="flex min-w-0 flex-1 flex-col items-center gap-2">
          <Preview comp={c} time={time} playing={playing} assets={assetMap} cues={cues} captionStyle={captionStyle} captionsOn={style?.data.captionStyle !== 'none'} />
          <div className="flex items-center gap-2">
            <Button size="icon" variant="ghost" aria-label="Início" onClick={() => setTime(0)}>
              <SkipBack className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="primary" aria-label={playing ? 'Pausar' : 'Reproduzir'} onClick={() => setPlaying(!playing)} disabled={total <= 0}>
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </Button>
            <span className="font-mono text-xs tabular-nums text-muted">
              {formatMs(time)} / {formatMs(total)}
            </span>
          </div>
          <p className="text-[11px] text-faint">Prévia aproximada no navegador. O render final aplica movimento de câmera, acabamento do estilo e mixagem no FFmpeg.</p>
        </div>

        {/* Inspetor */}
        <Card title={selectedClip ? 'Clipe' : 'Composição'} className="w-64 shrink-0 overflow-y-auto xl:w-80">
          {selectedClip && selectedTrack ? (
            <ClipInspector
              clip={selectedClip}
              track={selectedTrack}
              asset={selectedClip.assetId ? assetMap.get(selectedClip.assetId) : undefined}
              onChange={(p) => updateClip(selectedTrack.id, selectedClip.id, p)}
              onSplit={splitSelected}
              onDelete={removeSelected}
            />
          ) : (
            <div className="space-y-3">
              <Field label="Estilo visual">
                <Select value={c.styleId ?? ''} onChange={(e) => setC({ ...c, styleId: e.target.value || null })}>
                  <option value="">Nenhum</option>
                  {styles.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Legendas (gravadas no vídeo)">
                <Select value={c.subtitleAssetId ?? ''} onChange={(e) => setC({ ...c, subtitleAssetId: e.target.value || null })}>
                  <option value="">Sem legendas</option>
                  {allAssets
                    .filter((a) => a.kind === 'subtitle')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title}
                      </option>
                    ))}
                </Select>
              </Field>
              <Field label="Cor de fundo">
                <div className="flex gap-2">
                  <input type="color" aria-label="Cor de fundo" value={c.background} onChange={(e) => setC({ ...c, background: e.target.value })} className="h-9 w-10 rounded border border-line bg-transparent" />
                  <Input value={c.background} onChange={(e) => setC({ ...c, background: e.target.value })} className="font-mono text-xs" />
                </div>
              </Field>
              <div className="text-xs text-muted">
                {c.width}×{c.height} · {c.fps} fps · duração {formatMs(total)}
              </div>
              <div className="rounded-lg bg-panel-2 p-2.5 text-[11px] leading-relaxed text-muted">
                <strong className="text-fg">Atalhos:</strong> Espaço reproduz · S divide no cursor · Delete remove · Ctrl+Z / Ctrl+Y desfaz/refaz · Ctrl+S salva. Arraste clipes para mover e a borda direita para aparar.
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Timeline */}
      <Timeline
        tracks={c.tracks}
        assets={assetMap}
        zoom={zoom}
        time={time}
        total={total}
        sel={sel}
        onSeek={(t) => {
          setTime(t);
          setPlaying(false);
        }}
        onSelect={setSel}
        onMoveClip={(trackId, clipId, patch) => updateClip(trackId, clipId, patch)}
        onToggleMute={(trackId) => setTracks((ts) => ts.map((t) => (t.id === trackId ? { ...t, muted: !t.muted } : t)))}
        toolbar={
          <>
            <Button size="sm" variant="ghost" onClick={addText} icon={<Type className="h-3.5 w-3.5" />}>
              Texto
            </Button>
            <Button size="sm" variant="ghost" onClick={() => addTrack('video')} icon={<ImageIcon className="h-3.5 w-3.5" />}>
              Faixa de vídeo
            </Button>
            <Button size="sm" variant="ghost" onClick={() => addTrack('audio')} icon={<Music className="h-3.5 w-3.5" />}>
              Faixa de áudio
            </Button>
            <Button size="sm" variant="ghost" onClick={splitSelected} disabled={!sel} icon={<Scissors className="h-3.5 w-3.5" />}>
              Dividir
            </Button>
            <span className="ml-auto flex items-center gap-1">
              <Button size="icon" variant="ghost" aria-label="Diminuir zoom" onClick={() => setZoom((z) => Math.max(10, z / 1.4))}>
                <ZoomOut className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="ghost" aria-label="Aumentar zoom" onClick={() => setZoom((z) => Math.min(400, z * 1.4))}>
                <ZoomIn className="h-4 w-4" />
              </Button>
            </span>
          </>
        }
      />
      {renderOpen && <RenderModal comp={c} presets={presets} onClose={() => setRenderOpen(false)} />}
    </div>
  );
}

/* ----------------------------------------- Prévia ----------------------------------------- */

const FX_TRANSFORM: Record<string, (p: number) => string> = {
  none: () => 'scale(1)',
  zoom_in: (p) => `scale(${1 + 0.18 * p})`,
  zoom_out: (p) => `scale(${1.18 - 0.18 * p})`,
  pan_left: (p) => `scale(1.15) translateX(${6 - 12 * p}%)`,
  pan_right: (p) => `scale(1.15) translateX(${-6 + 12 * p}%)`,
  pan_up: (p) => `scale(1.15) translateY(${6 - 12 * p}%)`,
  pan_down: (p) => `scale(1.15) translateY(${-6 + 12 * p}%)`,
  shake: (p) => `scale(1.08) translate(${Math.sin(p * 90) * 0.8}%, ${Math.cos(p * 70) * 0.8}%)`,
};

function Preview({ comp, time, playing, assets, cues, captionStyle, captionsOn }: { comp: Composition; time: number; playing: boolean; assets: Map<string, Asset>; cues: Cue[]; captionStyle: TextStyle; captionsOn: boolean }) {
  const visible = comp.tracks
    .filter((t) => t.kind === 'video' && !t.muted)
    .flatMap((t) => t.clips.filter((c) => time >= c.start && time < c.start + c.duration));
  const texts = comp.tracks.filter((t) => t.kind === 'text' && !t.muted).flatMap((t) => t.clips.filter((c) => time >= c.start && time < c.start + c.duration));
  const audioClips = comp.tracks.filter((t) => t.kind === 'audio' && !t.muted).flatMap((t) => t.clips);
  const cue = captionsOn ? cues.find((q) => time >= q.start && time < q.end) : undefined;
  const scale = 360 / Math.max(comp.width, comp.height);
  const w = comp.width * scale;
  const h = comp.height * scale;
  const fontScale = h / 1920;

  return (
    <div className="relative overflow-hidden rounded-lg shadow-xl" style={{ width: w, height: h, background: comp.background }}>
      {visible.map((clip) => {
        const a = clip.assetId ? assets.get(clip.assetId) : undefined;
        if (!a) return null;
        const p = (time - clip.start) / clip.duration;
        const fadeIn = clip.fadeInMs ? Math.min(1, (time - clip.start) / clip.fadeInMs) : 1;
        const fadeOut = clip.fadeOutMs ? Math.min(1, (clip.start + clip.duration - time) / clip.fadeOutMs) : 1;
        return (
          <div key={clip.id} className="absolute inset-0 overflow-hidden" style={{ opacity: Math.min(fadeIn, fadeOut) }}>
            {a.kind === 'image' ? (
              <img src={mediaUrl(a.id)} alt="" className="h-full w-full object-cover" style={{ transform: (FX_TRANSFORM[clip.cameraFx ?? 'none'] ?? FX_TRANSFORM.none!)(p) }} />
            ) : (
              <SyncedVideo src={mediaUrl(a.id)} at={(time - clip.start + clip.inPoint) / 1000} playing={playing} />
            )}
          </div>
        );
      })}
      {texts.map((t) => (
        <TextOverlay key={t.id} text={t.text ?? ''} style={t.textStyle ?? captionStyle} fontScale={fontScale} />
      ))}
      {cue && <TextOverlay text={cue.text} style={captionStyle} fontScale={fontScale} />}
      {audioClips.map((clip) => {
        const a = clip.assetId ? assets.get(clip.assetId) : undefined;
        const active = time >= clip.start && time < clip.start + clip.duration;
        return a && active ? <SyncedAudio key={clip.id} src={mediaUrl(a.id)} at={(time - clip.start + clip.inPoint) / 1000} playing={playing} volume={clip.volume} /> : null;
      })}
    </div>
  );
}

function TextOverlay({ text, style, fontScale }: { text: string; style: TextStyle; fontScale: number }) {
  const ow = Math.max(0.5, style.outlineWidth * fontScale);
  const shadow = [style.outlineWidth > 0 && `${ow}px 0 ${style.outlineColor}, -${ow}px 0 ${style.outlineColor}, 0 ${ow}px ${style.outlineColor}, 0 -${ow}px ${style.outlineColor}`, style.shadow && '1px 2px 3px rgba(0,0,0,.6)']
    .filter(Boolean)
    .join(',');
  const parts = text.split(/(\*[^*]+\*|\d[\d.,%]*)/g).filter(Boolean);
  return (
    <div
      className="pointer-events-none absolute inset-x-0 flex px-[8%]"
      style={{
        top: style.position === 'top' ? '10%' : style.position === 'middle' ? '50%' : undefined,
        bottom: style.position === 'bottom' ? '14%' : undefined,
        transform: style.position === 'middle' ? 'translateY(-50%)' : undefined,
        justifyContent: style.align === 'left' ? 'flex-start' : style.align === 'right' ? 'flex-end' : 'center',
      }}
    >
      <span style={{ fontFamily: `'${style.fontFamily}', sans-serif`, fontSize: style.fontSize * fontScale, color: style.color, fontWeight: 800, textShadow: shadow, textAlign: style.align, textTransform: style.uppercase ? 'uppercase' : 'none', lineHeight: 1.15 }}>
        {parts.map((p, i) => (
          <span key={i} style={/^\*.+\*$/.test(p) || /^\d/.test(p) ? { color: style.highlightColor ?? '#FFD400' } : undefined}>
            {p.replace(/^\*|\*$/g, '')}
          </span>
        ))}
      </span>
    </div>
  );
}

function SyncedVideo({ src, at, playing }: { src: string; at: number; playing: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (Math.abs(v.currentTime - at) > 0.3) v.currentTime = at;
    if (playing && v.paused) void v.play().catch(() => undefined);
    if (!playing && !v.paused) v.pause();
  }, [at, playing]);
  return <video ref={ref} src={src} muted className="h-full w-full object-cover" preload="auto" />;
}

function SyncedAudio({ src, at, playing, volume }: { src: string; at: number; playing: boolean; volume: number }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    a.volume = Math.min(1, volume);
    if (Math.abs(a.currentTime - at) > 0.3) a.currentTime = at;
    if (playing && a.paused) void a.play().catch(() => undefined);
    if (!playing && !a.paused) a.pause();
  }, [at, playing, volume]);
  return <audio ref={ref} src={src} preload="auto" />;
}

/* ---------------------------------------- Timeline ---------------------------------------- */

function Timeline({
  tracks, assets, zoom, time, total, sel, onSeek, onSelect, onMoveClip, onToggleMute, toolbar,
}: {
  tracks: Track[];
  assets: Map<string, Asset>;
  zoom: number;
  time: number;
  total: number;
  sel: Sel;
  onSeek: (t: number) => void;
  onSelect: (s: Sel) => void;
  onMoveClip: (trackId: string, clipId: string, patch: Partial<Clip>) => void;
  onToggleMute: (trackId: string) => void;
  toolbar: ReactNode;
}) {
  const width = Math.max(800, ((total + 10_000) / 1000) * zoom);
  const drag = useRef<{ trackId: string; clipId: string; mode: 'move' | 'trim'; x0: number; start0: number; dur0: number; max: number | null } | null>(null);
  const [ghost, setGhost] = useState<{ clipId: string; start: number; duration: number } | null>(null);

  const onDown = (e: ReactPointerEvent, track: Track, clip: Clip, mode: 'move' | 'trim') => {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const a = clip.assetId ? assets.get(clip.assetId) : undefined;
    const max = a && a.kind !== 'image' && a.durationMs ? a.durationMs - clip.inPoint : null;
    drag.current = { trackId: track.id, clipId: clip.id, mode, x0: e.clientX, start0: clip.start, dur0: clip.duration, max };
    onSelect({ trackId: track.id, clipId: clip.id });
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dms = ((e.clientX - d.x0) / zoom) * 1000;
    if (d.mode === 'move') setGhost({ clipId: d.clipId, start: Math.max(0, Math.round(d.start0 + dms)), duration: d.dur0 });
    else setGhost({ clipId: d.clipId, start: d.start0, duration: Math.max(200, Math.min(d.max ?? Infinity, Math.round(d.dur0 + dms))) });
  };
  const onUp = () => {
    const d = drag.current;
    if (d && ghost) onMoveClip(d.trackId, d.clipId, { start: ghost.start, duration: ghost.duration });
    drag.current = null;
    setGhost(null);
  };

  const ticks = [];
  const step = zoom < 30 ? 10 : zoom < 80 ? 5 : 1;
  for (let s = 0; s * 1000 < width / zoom * 1000; s += step) ticks.push(s);

  return (
    <div className="shrink-0 rounded-xl border border-line bg-panel">
      <div className="flex items-center gap-1 border-b border-line px-2 py-1">{toolbar}</div>
      <div className="flex max-h-64 overflow-auto">
        <div className="sticky left-0 z-20 w-36 shrink-0 border-r border-line bg-panel">
          <div className="h-6 border-b border-line" />
          {tracks.map((t) => (
            <div key={t.id} className="flex h-12 items-center gap-1.5 border-b border-line px-2 text-xs">
              {t.kind === 'video' ? <ImageIcon className="h-3.5 w-3.5 text-faint" /> : t.kind === 'audio' ? <Music className="h-3.5 w-3.5 text-faint" /> : <Type className="h-3.5 w-3.5 text-faint" />}
              <span className="flex-1 truncate">{t.name}</span>
              <button type="button" aria-label={t.muted ? 'Ativar faixa' : 'Silenciar/ocultar faixa'} onClick={() => onToggleMute(t.id)}>
                {t.muted ? <VolumeX className="h-3.5 w-3.5 text-warn" /> : <Volume2 className="h-3.5 w-3.5 text-faint hover:text-fg" />}
              </button>
            </div>
          ))}
        </div>
        <div className="relative" style={{ width }} onPointerMove={onMove} onPointerUp={onUp}>
          <div
            className="relative h-6 cursor-pointer border-b border-line"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              onSeek(Math.max(0, ((e.clientX - r.left) / zoom) * 1000));
            }}
          >
            {ticks.map((s) => (
              <span key={s} className="absolute top-0 h-full border-l border-line pl-1 text-[10px] text-faint" style={{ left: s * zoom }}>
                {formatMs(s * 1000)}
              </span>
            ))}
          </div>
          {tracks.map((t) => (
            <div key={t.id} className={cx('relative h-12 border-b border-line', t.muted && 'opacity-40')} onClick={() => onSelect(null)}>
              {t.clips.map((clip) => {
                const g = ghost?.clipId === clip.id ? ghost : null;
                const start = g?.start ?? clip.start;
                const dur = g?.duration ?? clip.duration;
                const a = clip.assetId ? assets.get(clip.assetId) : undefined;
                const isSel = sel?.clipId === clip.id;
                return (
                  <div
                    key={clip.id}
                    role="button"
                    tabIndex={0}
                    aria-label={a?.title ?? clip.text ?? 'Clipe'}
                    onPointerDown={(e) => onDown(e, t, clip, 'move')}
                    onClick={(e) => e.stopPropagation()}
                    className={cx(
                      'absolute top-1 flex h-10 cursor-grab touch-none select-none items-center overflow-hidden rounded-md border text-[11px] active:cursor-grabbing',
                      t.kind === 'video' ? 'border-blue/50 bg-blue/20' : t.kind === 'audio' ? 'border-ok/50 bg-ok/20' : 'border-warn/50 bg-warn/20',
                      isSel && 'ring-2 ring-accent',
                    )}
                    style={{ left: (start / 1000) * zoom, width: Math.max(6, (dur / 1000) * zoom) }}
                  >
                    {a?.kind === 'image' && <img src={mediaUrl(a.id)} alt="" className="h-full w-10 shrink-0 object-cover opacity-80" draggable={false} />}
                    <span className="truncate px-1.5">{a?.title ?? clip.text ?? '—'}</span>
                    <span className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-white/10 hover:bg-white/30" onPointerDown={(e) => onDown(e, t, clip, 'trim')} aria-hidden />
                  </div>
                );
              })}
            </div>
          ))}
          <div className="pointer-events-none absolute inset-y-0 z-10 w-px bg-err" style={{ left: (time / 1000) * zoom }} />
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------- Inspetor ---------------------------------------- */

function ClipInspector({ clip, track, asset, onChange, onSplit, onDelete }: { clip: Clip; track: Track; asset?: Asset; onChange: (p: Partial<Clip>) => void; onSplit: () => void; onDelete: () => void }) {
  return (
    <div className="space-y-3">
      <div className="text-sm font-medium">{asset?.title ?? 'Texto'}</div>
      {track.kind === 'text' && (
        <>
          <Field label="Texto (use *palavra* para destacar)">
            <Textarea value={clip.text ?? ''} onChange={(e) => onChange({ text: e.target.value })} rows={3} />
          </Field>
          {clip.textStyle && <TextStyleEditor value={clip.textStyle} onChange={(v) => onChange({ textStyle: v })} />}
        </>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Início (s)">
          <NumberField aria-label="Início em segundos" decimals={2} min={0} max={3600} value={clip.start / 1000} onCommit={(v) => onChange({ start: Math.round((v ?? 0) * 1000) })} />
        </Field>
        <Field label="Duração (s)">
          <NumberField aria-label="Duração em segundos" decimals={2} min={0.1} max={3600} value={clip.duration / 1000} onCommit={(v) => onChange({ duration: Math.max(100, Math.round((v ?? 0.1) * 1000)) })} />
        </Field>
        {asset && asset.kind !== 'image' && (
          <Field label="Corte inicial (s)">
            <NumberField aria-label="Corte inicial em segundos" decimals={2} min={0} max={36000} value={clip.inPoint / 1000} onCommit={(v) => onChange({ inPoint: Math.round((v ?? 0) * 1000) })} />
          </Field>
        )}
        {(track.kind === 'audio' || asset?.kind === 'video') && (
          <Field label={`Volume (${Math.round(clip.volume * 100)}%)`}>
            <input type="range" min={0} max={2} step={0.01} value={clip.volume} onChange={(e) => onChange({ volume: Number(e.target.value) })} className="accent-[var(--c-accent)]" />
          </Field>
        )}
        <Field label="Fade in (s)">
          <NumberField aria-label="Fade in em segundos" decimals={2} min={0} max={60} value={clip.fadeInMs / 1000} onCommit={(v) => onChange({ fadeInMs: Math.round((v ?? 0) * 1000) })} />
        </Field>
        <Field label="Fade out (s)">
          <NumberField aria-label="Fade out em segundos" decimals={2} min={0} max={60} value={clip.fadeOutMs / 1000} onCommit={(v) => onChange({ fadeOutMs: Math.round((v ?? 0) * 1000) })} />
        </Field>
      </div>
      {asset?.kind === 'image' && (
        <Field label="Movimento de câmera">
          <Select value={clip.cameraFx ?? 'none'} onChange={(e) => onChange({ cameraFx: e.target.value as Clip['cameraFx'] })}>
            {CAMERA_FX.map((f) => (
              <option key={f} value={f}>
                {CAMERA_FX_LABEL[f]}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <div className="flex gap-2">
        <Button size="sm" onClick={onSplit} icon={<Scissors className="h-3.5 w-3.5" />}>
          Dividir no cursor
        </Button>
        <Button size="sm" variant="danger" onClick={onDelete} icon={<Trash2 className="h-3.5 w-3.5" />}>
          Remover
        </Button>
      </div>
    </div>
  );
}

/* ----------------------------------------- Render ----------------------------------------- */

function RenderModal({ comp, presets, onClose }: { comp: Composition; presets: RenderPreset[]; onClose: () => void }) {
  const [presetId, setPresetId] = useState(comp.presetId);
  const [loudness, setLoudness] = useState(true);
  const [mobile, setMobile] = useState(true);
  const [cover, setCover] = useState(true);
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const preset = presets.find((p) => p.id === presetId);
  const total = duration(comp.tracks);
  const tooLong = preset?.maxDurationSec != null && total / 1000 > preset.maxDurationSec;

  const start = async () => {
    setBusy(true);
    try {
      const j = await api<Job>('render.start', { compositionId: comp.id, presetId, loudnessNormalize: loudness, alsoMobileVersion: mobile, makeCover: cover });
      setJobId(j.id);
    } catch (err) {
      reportError(err, 'Não foi possível iniciar o render');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Renderizar vídeo" footer={<><Button onClick={onClose}>Fechar</Button><Button variant="primary" loading={busy} disabled={!!jobId && !result} onClick={start} icon={<Film className="h-4 w-4" />}>Iniciar render</Button></>}>
      <div className="space-y-3">
        <Field label="Preset de saída">
          <Select value={presetId} onChange={(e) => setPresetId(e.target.value)}>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
        {preset && (
          <p className="text-xs text-muted">
            {preset.width}×{preset.height}, {preset.fps} fps, vídeo {preset.videoBitrate}, áudio {preset.audioBitrate}, H.264 + AAC (MP4). Duração: {formatMs(total)}.
          </p>
        )}
        {tooLong && <p className="rounded-lg bg-warn/10 p-2 text-xs text-warn">A duração passa do limite usual da plataforma ({preset?.maxDurationSec} s). O render funciona, mas a publicação pode ser recusada.</p>}
        <Toggle checked={loudness} onChange={setLoudness} label="Normalizar volume para −14 LUFS (padrão das redes)" />
        <Toggle checked={mobile} onChange={setMobile} label="Gerar também versão leve para celular (~6 Mbps)" />
        <Toggle checked={cover} onChange={setCover} label="Gerar imagem de capa" />
        <JobInline jobId={jobId} onDone={(j) => j.status === 'succeeded' && setResult(j.result)} />
        {result && (
          <div className="space-y-2 rounded-lg border border-ok/30 bg-ok/10 p-3 text-sm">
            <video src={mediaUrl(String(result.assetId))} controls className="max-h-72 w-full rounded bg-black" />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => api('assets.reveal', { id: String(result.assetId) }).catch(reportError)} icon={<FolderOpen className="h-3.5 w-3.5" />}>
                Mostrar arquivo
              </Button>
              {typeof result.mobileAssetId === 'string' && (
                <Button size="sm" onClick={() => api('assets.reveal', { id: String(result.mobileAssetId) }).catch(reportError)} icon={<FolderOpen className="h-3.5 w-3.5" />}>
                  Versão celular
                </Button>
              )}
            </div>
            {Array.isArray(result.notes) && result.notes.length > 0 && <ul className="list-disc pl-4 text-xs text-muted">{(result.notes as string[]).map((n) => <li key={n}>{n}</li>)}</ul>}
          </div>
        )}
      </div>
    </Modal>
  );
}
