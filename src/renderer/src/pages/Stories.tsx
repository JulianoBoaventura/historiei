import { useEffect, useMemo, useState } from 'react';
import type React from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import {
  Search, Sparkles, BookOpen, Plus, Trash2, Save, ArrowUp, ArrowDown, Image as ImageIcon, AudioLines, Film, ListOrdered, FileText, History, LayoutList, Clock,
} from 'lucide-react';
import type { Character, Scene, Story, StylePreset } from '@shared/types';
import { CAMERA_FX } from '@shared/types';
import { extractJsonArray, readingStats } from '@shared/text';
import { api } from '../lib/api';
import { useAutosave, useLoad, useStyles, saveStateLabel, CAMERA_FX_LABEL, norm } from '../lib/hooks';
import { useApp, reportError } from '../store/app';
import { Badge, Button, Card, Empty, Field, Input, Modal, NumberField, PageHeader, Select, Spinner, Tabs, Textarea, cx } from '../components/ui';
import { ProjectGate, SideDock } from '../components/common';
import { AssistPanel, type AssistTask } from '../components/AssistPanel';
import { VersionsPanel } from '../components/VersionsPanel';
import { confirmDialog } from '../components/dialogs';

const STATUS_LABEL: Record<Story['status'], string> = { idea: 'Ideia', draft: 'Rascunho', review: 'Revisão', final: 'Final' };
type Tab = 'overview' | 'structure' | 'script' | 'scenes' | 'versions';

export function StoriesPage() {
  return <ProjectGate>{(projectId) => <StoriesWorkspace projectId={projectId} />}</ProjectGate>;
}

function StoriesWorkspace({ projectId }: { projectId: string }) {
  const [params, setParams] = useSearchParams();
  const { data: stories, setData: setStories, loading, reload } = useLoad(() => api<Story[]>('stories.list', { projectId }), [projectId], [] as Story[]);
  const [newOpen, setNewOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | Story['status']>('');
  // Um ?id= de outro projeto (ou de uma história excluída) não pode abrir no editor.
  const fromUrl = params.get('id');
  const selectedId = loading ? null : stories.some((s) => s.id === fromUrl) ? fromUrl : (stories[0]?.id ?? null);
  const visible = useMemo(() => {
    const q = norm(query.trim());
    return stories.filter((s) => (!statusFilter || s.status === statusFilter) && (!q || norm(`${s.title} ${s.logline}`).includes(q)));
  }, [stories, query, statusFilter]);

  const create = async (title: string) => {
    try {
      const s = await api<Story>('stories.create', { projectId, title });
      setStories((xs) => [s, ...xs]);
      setParams({ id: s.id });
      setNewOpen(false);
    } catch (err) {
      reportError(err);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        icon={<BookOpen className="h-5 w-5" />}
        title="Histórias e roteiros"
        subtitle="Ideia → logline → sinopse → estrutura → roteiro → cenas"
        actions={
          <Button variant="primary" onClick={() => setNewOpen(true)} icon={<Plus className="h-4 w-4" />}>
            Nova história
          </Button>
        }
      />
      {loading ? (
        <Spinner />
      ) : stories.length === 0 ? (
        <Empty icon={<BookOpen className="h-8 w-8" />} title="Nenhuma história neste projeto" action={<Button variant="primary" onClick={() => setNewOpen(true)}>Criar história</Button>}>
          Comece por uma ideia. O assistente de IA ajuda com logline, sinopse, estrutura viral, roteiro e divisão em cenas.
        </Empty>
      ) : (
        <div className="flex min-h-0 flex-1 gap-4">
          <nav className="flex w-44 shrink-0 flex-col gap-1 overflow-y-auto xl:w-56" aria-label="Histórias">
            {stories.length > 3 && (
              <div className="mb-1 space-y-1">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
                  <Input aria-label="Buscar história" placeholder="Buscar…" value={query} onChange={(e) => setQuery(e.target.value)} className="h-8 pl-7 text-xs" />
                </div>
                <Select aria-label="Filtrar por status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as '' | Story['status'])} className="h-8 text-xs">
                  <option value="">Todos os status</option>
                  {Object.entries(STATUS_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {visible.length === 0 && (
              <button type="button" className="rounded-lg px-3 py-2 text-left text-xs text-muted hover:text-fg" onClick={() => { setQuery(''); setStatusFilter(''); }}>
                Nada encontrado. Limpar filtros
              </button>
            )}
            {visible.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setParams({ id: s.id })}
                className={cx('w-full rounded-lg px-3 py-2 text-left text-sm transition', s.id === selectedId ? 'bg-elev text-fg' : 'text-muted hover:bg-panel-2 hover:text-fg')}
              >
                <div className="truncate font-medium">{s.title}</div>
                <div className="text-[11px] text-faint">{STATUS_LABEL[s.status]}</div>
              </button>
            ))}
          </nav>
          {selectedId && (
            <StoryEditor
              key={selectedId}
              storyId={selectedId}
              projectId={projectId}
              initialSceneId={params.get('scene')}
              onChanged={(s) => setStories((xs) => xs.map((x) => (x.id === s.id ? s : x)))}
              onDeleted={() => {
                setParams({});
                void reload();
              }}
            />
          )}
        </div>
      )}
      <NewStoryModal open={newOpen} onClose={() => setNewOpen(false)} onCreate={create} />
    </div>
  );
}

function NewStoryModal({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (t: string) => Promise<void> }) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setTitle('');
  }, [open]);
  const submit = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      await onCreate(title.trim());
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova história"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!title.trim()} loading={busy} onClick={submit}>
            Criar
          </Button>
        </>
      }
    >
      <Field label="Título">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void submit()} maxLength={300} />
      </Field>
    </Modal>
  );
}

function StoryEditor({ storyId, projectId, initialSceneId, onChanged, onDeleted }: { storyId: string; projectId: string; initialSceneId?: string | null; onChanged: (s: Story) => void; onDeleted: () => void }) {
  const toast = useApp((s) => s.toast);
  const nav = useNavigate();
  const [story, setStory] = useState<Story | null>(null);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [tab, setTab] = useState<Tab>(initialSceneId ? 'scenes' : 'overview');
  const [versionKey, setVersionKey] = useState(0);
  const [versionNote, setVersionNote] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = async () => {
    try {
      const r = await api<{ story: Story; scenes: Scene[] }>('stories.get', { id: storyId });
      setStory(r.story);
      setScenes(r.scenes);
      setLoadError(null);
    } catch (err) {
      setLoadError((err as Error).message);
      reportError(err, 'Não foi possível abrir a história');
    }
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyId]);

  const autosave = useAutosave(
    story,
    async (s) => {
      if (!s) return;
      const { title, logline, synopsis, genre, tone, audience, themes, structure, script, status } = s;
      const saved = await api<Story>('stories.update', { id: s.id, patch: { title: title.trim() || 'Sem título', logline, synopsis, genre, tone, audience, themes, structure, script, status } });
      onChanged(saved);
    },
    1200,
    !!story,
  );

  if (loadError && !story)
    return (
      <div className="flex-1">
        <Empty icon={<BookOpen className="h-8 w-8" />} title="Não foi possível abrir esta história" action={<Button onClick={() => void load()}>Tentar de novo</Button>}>
          {loadError}
        </Empty>
      </div>
    );
  if (!story) return <Spinner />;
  const set = <K extends keyof Story>(k: K, v: Story[K]) => setStory({ ...story, [k]: v });

  const saveVersion = async (note: string) => {
    await autosave.flush();
    try {
      await api('stories.update', { id: story.id, patch: {}, versionNote: note.trim() || 'Versão salva manualmente' });
      setVersionNote(null);
      setVersionKey((k) => k + 1);
      toast({ kind: 'success', title: 'Versão salva' });
    } catch (err) {
      reportError(err);
    }
  };

  const remove = async () => {
    const ok = await confirmDialog({
      title: 'Excluir história',
      message: `Excluir "${story.title}", suas ${scenes.length} cena(s) e o histórico de versões? Esta ação não pode ser desfeita.`,
      danger: true,
      confirmLabel: 'Excluir',
      typeToConfirm: story.title,
    });
    if (!ok) return;
    try {
      await api('stories.delete', { id: story.id });
      onDeleted();
    } catch (err) {
      reportError(err);
    }
  };

  const exportAs = async (format: 'md' | 'txt' | 'fountain' | 'json') => {
    await autosave.flush();
    try {
      const r = await api<{ saved: string | null }>('stories.export', { id: story.id, format });
      if (r.saved) toast({ kind: 'success', title: 'História exportada', detail: r.saved });
    } catch (err) {
      reportError(err);
    }
  };

  const fieldForTask = (t: AssistTask): keyof Story | null =>
    (({ logline: 'logline', synopsis: 'synopsis', structure: 'structure', script: 'script', shorten: 'script', narration: 'script', rewrite: 'script', hook_loop: 'structure' }) as Partial<Record<AssistTask, keyof Story>>)[t] ?? null;

  const assistInput = (t: AssistTask) => {
    const base = [`Título: ${story.title}`, story.logline && `Logline: ${story.logline}`, story.genre && `Gênero: ${story.genre}`, story.tone && `Tom: ${story.tone}`, story.audience && `Público: ${story.audience}`, story.themes && `Temas: ${story.themes}`].filter(Boolean).join('\n');
    if (t === 'scenes' || t === 'shorten' || t === 'continuity' || t === 'narration' || t === 'rewrite') return `${base}\n\n${story.script || story.structure || story.synopsis}`;
    if (t === 'script') return `${base}\n\nSinopse:\n${story.synopsis}\n\nEstrutura:\n${story.structure}\n\nRoteiro atual:\n${story.script}`;
    if (t === 'structure' || t === 'hook_loop') return `${base}\n\nSinopse:\n${story.synopsis}`;
    return `${base}\n\nSinopse:\n${story.synopsis}`;
  };

  const FIELD_LABEL: Partial<Record<keyof Story, string>> = { logline: 'Logline', synopsis: 'Sinopse', structure: 'Estrutura', script: 'Roteiro' };
  const applyText = (text: string, t: AssistTask, mode: 'replace' | 'append') => {
    const f = fieldForTask(t) ?? (tab === 'structure' ? 'structure' : tab === 'overview' ? 'synopsis' : tab === 'script' ? 'script' : null);
    if (!f) {
      toast({ kind: 'info', title: 'Abra a aba onde o texto deve entrar', detail: 'Visão geral (sinopse), Estrutura ou Roteiro. Você também pode copiar o resultado.' });
      return;
    }
    const cur = String(story[f] ?? '');
    set(f, (mode === 'append' && cur ? `${cur}\n\n${text}` : text) as never);
    toast({ kind: 'info', title: `${FIELD_LABEL[f] ?? 'Texto'}: ${mode === 'append' ? 'texto acrescentado' : 'texto substituído'}`, detail: 'A versão anterior continua no histórico (aba Versões).' });
  };

  const createScenes = async (text: string) => {
    const arr = extractJsonArray(text);
    if (!arr?.length) {
      toast({ kind: 'error', title: 'Resposta sem cenas válidas', detail: 'A IA não devolveu um array JSON. Tente gerar novamente.' });
      return;
    }
    const scenesIn = arr
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
      .map((x, i) => ({
        title: String(x.title ?? `Cena ${i + 1}`).slice(0, 300),
        summary: String(x.summary ?? ''),
        narration: String(x.narration ?? ''),
        visualDescription: String(x.visualDescription ?? ''),
        imagePrompt: String(x.imagePrompt ?? ''),
        cameraFx: (CAMERA_FX as readonly string[]).includes(String(x.cameraFx)) ? (x.cameraFx as Scene['cameraFx']) : 'none',
      }));
    const list = await api<Scene[]>('scenes.bulkCreate', { storyId: story.id, scenes: scenesIn });
    setScenes(list);
    setTab('scenes');
    toast({ kind: 'success', title: `${scenesIn.length} cena(s) criada(s)` });
  };

  const stats = readingStats(story.script);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 gap-4">
      <div className="@container flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-40 max-w-md flex-1">
            <Input aria-label="Título" value={story.title} onChange={(e) => set('title', e.target.value)} maxLength={300} className="h-10 text-base font-semibold" />
          </div>
          <Select aria-label="Status" value={story.status} onChange={(e) => set('status', e.target.value as Story['status'])} className="w-32">
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <span className="text-xs text-faint">{saveStateLabel(autosave.state)}</span>
          <div className="ml-auto flex gap-1.5">
            <Button size="sm" onClick={() => setVersionNote('')} icon={<Save className="h-3.5 w-3.5" />}>
              Salvar versão
            </Button>
            <Select aria-label="Exportar" value="" onChange={(e) => e.target.value && exportAs(e.target.value as 'md')} className="h-7 w-32 text-xs">
              <option value="">Exportar…</option>
              <option value="md">Markdown (.md)</option>
              <option value="txt">Texto (.txt)</option>
              <option value="fountain">Fountain</option>
              <option value="json">JSON</option>
            </Select>
            <Button size="sm" variant="danger" onClick={remove} icon={<Trash2 className="h-3.5 w-3.5" />} aria-label="Excluir história" />
          </div>
        </div>
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          items={[
            { id: 'overview', label: 'Visão geral', icon: <FileText className="h-3.5 w-3.5" /> },
            { id: 'structure', label: 'Estrutura', icon: <LayoutList className="h-3.5 w-3.5" /> },
            { id: 'script', label: 'Roteiro', icon: <BookOpen className="h-3.5 w-3.5" /> },
            { id: 'scenes', label: `Cenas (${scenes.length})`, icon: <ListOrdered className="h-3.5 w-3.5" /> },
            { id: 'versions', label: 'Versões', icon: <History className="h-3.5 w-3.5" /> },
          ]}
        />
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {tab === 'overview' && (
            <div className="space-y-3">
              <Field label="Logline (uma frase)">
                <Textarea value={story.logline} onChange={(e) => set('logline', e.target.value)} rows={2} maxLength={2000} />
              </Field>
              <div className="grid gap-3 @xl:grid-cols-3">
                <Field label="Gênero">
                  <Input value={story.genre} onChange={(e) => set('genre', e.target.value)} placeholder="Documentário, suspense, comédia…" maxLength={500} />
                </Field>
                <Field label="Tom">
                  <Input value={story.tone} onChange={(e) => set('tone', e.target.value)} placeholder="Misterioso, leve, épico…" maxLength={500} />
                </Field>
                <Field label="Público">
                  <Input value={story.audience} onChange={(e) => set('audience', e.target.value)} placeholder="Jovens adultos, infantil…" maxLength={500} />
                </Field>
              </div>
              <Field label="Temas">
                <Input value={story.themes} onChange={(e) => set('themes', e.target.value)} maxLength={5000} />
              </Field>
              <Field label="Sinopse">
                <Textarea value={story.synopsis} onChange={(e) => set('synopsis', e.target.value)} rows={10} maxLength={50000} />
              </Field>
            </div>
          )}
          {tab === 'structure' && (
            <Field label="Estrutura narrativa (atos, beats, gancho e loop)">
              <Textarea value={story.structure} onChange={(e) => set('structure', e.target.value)} rows={24} className="font-mono text-[13px]" />
            </Field>
          )}
          {tab === 'script' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                <span>{stats.words} palavras</span>
                <span className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />≈ {Math.floor(stats.seconds / 60)}:{String(stats.seconds % 60).padStart(2, '0')} de narração (150 palavras/min)
                </span>
                <Button size="sm" className="ml-auto" onClick={() => nav('/audio', { state: { text: story.script, title: story.title } })} disabled={!story.script.trim()} icon={<AudioLines className="h-3.5 w-3.5" />}>
                  Gerar narração
                </Button>
              </div>
              <Textarea aria-label="Roteiro" value={story.script} onChange={(e) => set('script', e.target.value)} rows={26} className="text-[15px] leading-7" />
            </div>
          )}
          {tab === 'scenes' && <ScenesTab storyId={story.id} projectId={projectId} scenes={scenes} setScenes={setScenes} initialSceneId={initialSceneId} />}
          {tab === 'versions' && (
            <VersionsPanel
              entityType="story"
              entityId={story.id}
              refreshKey={versionKey}
              onRestored={async () => {
                autosave.reset();
                await load();
              }}
            />
          )}
        </div>
      </div>
      <Modal
        open={versionNote !== null}
        onClose={() => setVersionNote(null)}
        title="Salvar versão"
        footer={
          <>
            <Button onClick={() => setVersionNote(null)}>Cancelar</Button>
            <Button variant="primary" onClick={() => saveVersion(versionNote ?? '')}>
              Salvar versão
            </Button>
          </>
        }
      >
        <Field label="Nota (opcional)" hint="Ex.: “Roteiro aprovado para narração”.">
          <Input value={versionNote ?? ''} onChange={(e) => setVersionNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveVersion(versionNote ?? '')} maxLength={300} />
        </Field>
      </Modal>
      <SideDock label="Assistente de escrita" icon={<Sparkles className="h-3.5 w-3.5" />}>
        <Card title="Assistente de escrita">
          <AssistPanel
            compact
            projectId={projectId}
            tasks={['logline', 'synopsis', 'structure', 'hook_loop', 'script', 'shorten', 'scenes', 'narration', 'rewrite', 'variations', 'continuity', 'caption_post', 'free']}
            defaultTask={tab === 'script' ? 'script' : tab === 'structure' ? 'structure' : tab === 'scenes' ? 'scenes' : 'synopsis'}
            getInput={assistInput}
            contextRefs={[{ type: 'project', id: projectId }]}
            onReplace={(t, task) => applyText(t, task, 'replace')}
            onAppend={(t, task) => applyText(t, task, 'append')}
            onScenes={createScenes}
          />
          <p className="mt-3 text-[11px] text-faint">O resultado só é aplicado quando você escolhe. Personagens e fatos canônicos do projeto são enviados como contexto.</p>
        </Card>
      </SideDock>
    </div>
  );
}

function ScenesTab({ storyId, projectId, scenes, setScenes, initialSceneId }: { storyId: string; projectId: string; scenes: Scene[]; setScenes: React.Dispatch<React.SetStateAction<Scene[]>>; initialSceneId?: string | null }) {
  const [selected, setSelected] = useState<string | null>(scenes.some((s) => s.id === initialSceneId) ? initialSceneId! : (scenes[0]?.id ?? null));
  // Se a cena selecionada sumiu (excluída, ou cenas recriadas pela IA), seleciona a primeira.
  useEffect(() => {
    if (!scenes.some((s) => s.id === selected)) setSelected(scenes[0]?.id ?? null);
  }, [scenes, selected]);
  const { data: styles } = useStyles();
  const { data: characters } = useLoad(() => api<Character[]>('characters.list', { projectId }), [projectId], [] as Character[]);
  const current = scenes.find((s) => s.id === selected) ?? null;

  const add = async () => {
    try {
      const s = await api<Scene>('scenes.create', { storyId, title: `Cena ${scenes.length + 1}` });
      setScenes((xs) => [...xs, s]);
      setSelected(s.id);
    } catch (err) {
      reportError(err);
    }
  };
  const move = async (idx: number, dir: -1 | 1) => {
    const ids = scenes.map((s) => s.id);
    const j = idx + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[idx], ids[j]] = [ids[j]!, ids[idx]!];
    try {
      setScenes(await api<Scene[]>('scenes.reorder', { storyId, orderedIds: ids }));
    } catch (err) {
      reportError(err);
    }
  };
  const remove = async (s: Scene) => {
    if (!(await confirmDialog({ title: 'Excluir cena', message: `Excluir "${s.title}"?`, danger: true, confirmLabel: 'Excluir' }))) return;
    try {
      await api('scenes.delete', { id: s.id });
      setScenes((xs) => xs.filter((x) => x.id !== s.id));
    } catch (err) {
      reportError(err);
    }
  };
  const totalMs = scenes.reduce((a, s) => a + (s.durationMs ?? 0), 0);

  return (
    <div className="flex flex-col gap-4 @3xl:flex-row">
      <div className="space-y-2 @3xl:w-60 @3xl:shrink-0">
        <Button className="w-full justify-center" onClick={add} icon={<Plus className="h-4 w-4" />}>
          Adicionar cena
        </Button>
        {totalMs > 0 && <div className="text-xs text-muted">Duração planejada: {Math.round(totalMs / 1000)} s</div>}
        <ol className="max-h-48 space-y-1 overflow-y-auto @3xl:max-h-none">
          {scenes.map((s, i) => (
            <li key={s.id} className={cx('group flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm', s.id === selected ? 'bg-elev' : 'hover:bg-panel-2')}>
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setSelected(s.id)}>
                <span className="mr-1.5 font-mono text-xs text-faint">{i + 1}.</span>
                <span className="truncate">{s.title || 'Sem título'}</span>
              </button>
              <button type="button" aria-label={`Mover "${s.title}" para cima`} disabled={i === 0} className="opacity-0 focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 disabled:invisible" onClick={() => move(i, -1)}>
                <ArrowUp className="h-3.5 w-3.5 text-faint hover:text-fg" />
              </button>
              <button type="button" aria-label={`Mover "${s.title}" para baixo`} disabled={i === scenes.length - 1} className="opacity-0 focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 disabled:invisible" onClick={() => move(i, 1)}>
                <ArrowDown className="h-3.5 w-3.5 text-faint hover:text-fg" />
              </button>
            </li>
          ))}
        </ol>
        {!scenes.length && <p className="text-xs text-muted">Sem cenas. Use “Dividir em cenas” no assistente para criar a partir do roteiro.</p>}
      </div>
      <div className="min-w-0 flex-1">
        {current ? (
          <SceneEditor
            key={current.id}
            scene={current}
            styles={styles}
            characters={characters}
            onSaved={(s) => setScenes((xs) => xs.map((x) => (x.id === s.id ? s : x)))}
            onDelete={() => remove(current)}
          />
        ) : (
          <p className="text-sm text-muted">Selecione uma cena.</p>
        )}
      </div>
    </div>
  );
}

function SceneEditor({ scene, styles, characters, onSaved, onDelete }: { scene: Scene; styles: StylePreset[]; characters: Character[]; onSaved: (s: Scene) => void; onDelete: () => void }) {
  const nav = useNavigate();
  const [s, setS] = useState(scene);
  const autosave = useAutosave(s, async (v) => {
    const { title, summary, content, visualDescription, narration, characterIds, imagePrompt, negativePrompt, seed, cameraFx, styleId, durationMs } = v;
    onSaved(await api<Scene>('scenes.update', { id: v.id, patch: { title, summary, content, visualDescription, narration, characterIds, imagePrompt, negativePrompt, seed, cameraFx, styleId, durationMs } }));
  });
  const set = <K extends keyof Scene>(k: K, v: Scene[K]) => setS({ ...s, [k]: v });
  const narrationStats = useMemo(() => readingStats(s.narration), [s.narration]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Título da cena" value={s.title} onChange={(e) => set('title', e.target.value)} maxLength={300} className="min-w-48 flex-1 font-medium" />
        <span className="text-xs text-faint">{saveStateLabel(autosave.state)}</span>
        <Button
          size="sm"
          onClick={() => nav('/images', { state: { prompt: s.imagePrompt || s.visualDescription, negativePrompt: s.negativePrompt, styleId: s.styleId, characterIds: s.characterIds, label: s.title } })}
          disabled={!(s.imagePrompt || s.visualDescription).trim()}
          icon={<ImageIcon className="h-3.5 w-3.5" />}
        >
          Gerar imagem
        </Button>
        <Button size="sm" onClick={() => nav('/audio', { state: { text: s.narration, title: s.title } })} disabled={!s.narration.trim()} icon={<AudioLines className="h-3.5 w-3.5" />}>
          Narrar
        </Button>
        <Button size="sm" variant="danger" onClick={onDelete} aria-label="Excluir cena" icon={<Trash2 className="h-3.5 w-3.5" />} />
      </div>
      <Field label="Resumo">
        <Textarea value={s.summary} onChange={(e) => set('summary', e.target.value)} rows={2} />
      </Field>
      <Field label="Narração" hint={`${narrationStats.words} palavras · ≈ ${narrationStats.seconds} s`}>
        <Textarea value={s.narration} onChange={(e) => set('narration', e.target.value)} rows={4} />
      </Field>
      <Field label="Descrição visual (o que aparece na tela)">
        <Textarea value={s.visualDescription} onChange={(e) => set('visualDescription', e.target.value)} rows={2} />
      </Field>
      <div className="grid gap-3 @2xl:grid-cols-2">
        <Field label="Prompt de imagem (inglês: cena primeiro, personagem curto no fim)">
          <Textarea value={s.imagePrompt} onChange={(e) => set('imagePrompt', e.target.value)} rows={4} className="font-mono text-xs" />
        </Field>
        <Field label="Prompt negativo">
          <Textarea value={s.negativePrompt} onChange={(e) => set('negativePrompt', e.target.value)} rows={4} className="font-mono text-xs" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
        <Field label="Movimento de câmera">
          <Select value={s.cameraFx} onChange={(e) => set('cameraFx', e.target.value as Scene['cameraFx'])}>
            {CAMERA_FX.map((f) => (
              <option key={f} value={f}>
                {CAMERA_FX_LABEL[f]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Estilo visual">
          <Select value={s.styleId ?? ''} onChange={(e) => set('styleId', e.target.value || null)}>
            <option value="">Estilo do projeto</option>
            {styles.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Duração (s)">
          <NumberField value={s.durationMs != null ? s.durationMs / 1000 : null} min={0} max={3600} decimals={1} allowEmpty placeholder="auto" onCommit={(v) => set('durationMs', v == null ? null : Math.round(v * 1000))} />
        </Field>
        <Field label="Seed (opcional)">
          <NumberField value={s.seed} min={0} max={4294967295} allowEmpty placeholder="aleatória" onCommit={(v) => set('seed', v)} />
        </Field>
      </div>
      {characters.length > 0 && (
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted">Personagens na cena</div>
          <div className="flex flex-wrap gap-1.5">
            {characters.map((c) => {
              const on = s.characterIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => set('characterIds', on ? s.characterIds.filter((x) => x !== c.id) : [...s.characterIds, c.id])}
                  className={cx('rounded-full border px-2.5 py-1 text-xs', on ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-fg')}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <Field label="Notas / conteúdo livre">
        <Textarea value={s.content} onChange={(e) => set('content', e.target.value)} rows={3} />
      </Field>
      <div className="flex gap-2 text-[11px] text-faint">
        <Film className="h-3.5 w-3.5" /> Dica: no Editor, “Montagem automática” distribui as imagens sobre a narração com os movimentos de câmera.
        <Badge className="ml-auto">salvamento automático</Badge>
      </div>
    </div>
  );
}
