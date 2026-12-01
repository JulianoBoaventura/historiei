import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Library, Plus, Star, Upload, Download, BookOpen, Palette, Search, AudioLines, Clapperboard, PenTool, Trash2 } from 'lucide-react';
import type { Job, ReferenceVideo, Skill, SkillCategory } from '@shared/types';
import { SKILL_CATEGORIES } from '@shared/types';
import { api } from '../lib/api';
import { withCostConfirm } from '../lib/actions';
import { useLoad } from '../lib/hooks';
import { useApp, useCurrentProject, reportError } from '../store/app';
import { Badge, Button, Empty, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, Toggle, cx } from '../components/ui';
import { ChatModelPicker, JobInline } from '../components/common';
import { confirmDialog } from '../components/dialogs';

export const SKILL_LABEL: Record<SkillCategory, string> = { audio: 'Áudio', animacao: 'Animação', design: 'Design gráfico' };
const ICON: Record<SkillCategory, typeof AudioLines> = { audio: AudioLines, animacao: Clapperboard, design: PenTool };

type Draft = { id?: string; category: SkillCategory; name: string; description: string; instructions: string; promptHint: string; tags: string };

export function SkillsPage() {
  const [category, setCategory] = useState<SkillCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const { data: skills, loading, reload } = useLoad(() => api<Skill[]>('skills.list', { category: category === 'all' ? undefined : category, search: search.trim() || undefined }), [category, search], [] as Skill[]);
  const [selected, setSelected] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [storyOpen, setStoryOpen] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  const toast = useApp((s) => s.toast);

  const toggle = (id: string) => setSelected((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]));
  const edit = (s: Skill) => setDraft({ id: s.id, category: s.category, name: s.name, description: s.description, instructions: s.instructions, promptHint: s.promptHint, tags: s.tags.join(', ') });
  const save = async () => {
    if (!draft) return;
    try {
      await api('skills.save', { ...draft, tags: draft.tags.split(',').map((t) => t.trim()).filter(Boolean) });
      setDraft(null);
      await reload();
    } catch (err) {
      reportError(err);
    }
  };
  const remove = async () => {
    if (!draft?.id) return;
    if (!(await confirmDialog({ title: 'Excluir skill', message: `Excluir "${draft.name}" da biblioteca?`, danger: true, confirmLabel: 'Excluir' }))) return;
    try {
      await api('skills.delete', { id: draft.id });
      setSelected((xs) => xs.filter((x) => x !== draft.id));
      setDraft(null);
      await reload();
    } catch (err) {
      reportError(err);
    }
  };
  const favorite = async (s: Skill) => {
    try {
      await api('skills.favorite', { id: s.id, favorite: !s.favorite });
      await reload();
    } catch (err) {
      reportError(err);
    }
  };
  const exportAll = async () => {
    try {
      const r = await api<{ saved: string | null }>('skills.export', { ids: selected });
      if (r.saved) toast({ kind: 'success', title: 'Skills exportadas', detail: r.saved });
    } catch (err) {
      reportError(err);
    }
  };
  const importFile = async () => {
    try {
      const r = await api<{ imported: number }>('skills.import');
      if (r.imported) {
        toast({ kind: 'success', title: `${r.imported} skill(s) importada(s)` });
        await reload();
      }
    } catch (err) {
      reportError(err);
    }
  };

  const counts = useMemo(() => Object.fromEntries(SKILL_CATEGORIES.map((c) => [c, skills.filter((s) => s.category === c).length])), [skills]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        icon={<Library className="h-5 w-5" />}
        title="Biblioteca de skills"
        subtitle="Técnicas de áudio, animação e design gráfico aprendidas de cada vídeo de referência analisado. Elas se somam sem repetir e servem para qualquer vídeo futuro."
        actions={
          <>
            <Button onClick={importFile} icon={<Upload className="h-4 w-4" />}>
              Importar
            </Button>
            <Button onClick={exportAll} disabled={!skills.length} icon={<Download className="h-4 w-4" />}>
              {selected.length ? `Exportar ${selected.length}` : 'Exportar'}
            </Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setDraft({ category: category === 'all' ? 'animacao' : category, name: '', description: '', instructions: '', promptHint: '', tags: '' })}>
              Nova skill
            </Button>
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {(['all', ...SKILL_CATEGORIES] as const).map((c) => (
          <button key={c} type="button" onClick={() => setCategory(c)} className={cx('rounded-full border px-3 py-1 text-xs', category === c ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-fg')}>
            {c === 'all' ? 'Todas' : `${SKILL_LABEL[c]}${category === 'all' ? ` (${counts[c] ?? 0})` : ''}`}
          </button>
        ))}
        <div className="relative ml-auto w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar skill" aria-label="Buscar skill" className="pl-8" />
        </div>
      </div>
      {selected.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-accent/40 bg-accent-soft p-2 text-sm">
          <span className="px-1">{selected.length} skill(s) selecionada(s)</span>
          <Button size="sm" variant="primary" icon={<BookOpen className="h-3.5 w-3.5" />} onClick={() => setStoryOpen(true)}>
            Criar história com elas
          </Button>
          <Button size="sm" icon={<Palette className="h-3.5 w-3.5" />} onClick={() => setStyleOpen(true)}>
            Criar estilo visual
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
            Limpar
          </Button>
        </div>
      )}
      {loading && !skills.length ? (
        <Spinner />
      ) : !skills.length ? (
        <Empty icon={<Library className="h-8 w-8" />} title={search ? 'Nenhuma skill encontrada' : 'A biblioteca ainda está vazia'}>
          Analise um vídeo em Vídeos de referência: as técnicas de áudio, animação e design que a IA identificar entram aqui automaticamente. Você também pode criar skills à mão.
        </Empty>
      ) : (
        <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-1 gap-3 overflow-y-auto pr-1 md:grid-cols-2 2xl:grid-cols-3">
          {skills.map((s) => {
            const Icon = ICON[s.category];
            const on = selected.includes(s.id);
            return (
              <div key={s.id} className={cx('flex gap-3 rounded-xl border bg-panel p-3', on ? 'border-accent' : 'border-line')}>
                <input type="checkbox" checked={on} onChange={() => toggle(s.id)} aria-label={`Selecionar ${s.name}`} className="mt-1 h-4 w-4 shrink-0 accent-[var(--c-accent)]" />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => edit(s)}>
                  <div className="flex items-center gap-1.5">
                    <Icon className="h-3.5 w-3.5 shrink-0 text-muted" />
                    <span className="truncate text-sm font-medium">{s.name}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-muted">{s.description || s.instructions}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    <Badge>{SKILL_LABEL[s.category]}</Badge>
                    <Badge tone={s.uses > 1 ? 'accent' : 'neutral'}>{s.uses > 1 ? `vista em ${s.uses} vídeos` : s.origin === 'user' ? 'criada por você' : '1 vídeo'}</Badge>
                    {s.tags.slice(0, 3).map((t) => (
                      <span key={t} className="text-[11px] text-faint">
                        #{t}
                      </span>
                    ))}
                  </div>
                </button>
                <button type="button" aria-label={s.favorite ? 'Remover dos favoritos' : 'Favoritar'} onClick={() => favorite(s)} className="self-start text-faint hover:text-warn">
                  <Star className={cx('h-4 w-4', s.favorite && 'fill-current text-warn')} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Editar skill' : 'Nova skill'} width="max-w-xl">
        {draft && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <Field label="Nome" className="col-span-2">
                <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </Field>
              <Field label="Categoria">
                <Select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as SkillCategory })}>
                  {SKILL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {SKILL_LABEL[c]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="O que é">
              <Textarea rows={2} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </Field>
            <Field label="Como aplicar (vai para a IA)">
              <Textarea rows={4} value={draft.instructions} onChange={(e) => setDraft({ ...draft, instructions: e.target.value })} />
            </Field>
            {draft.category !== 'audio' && (
              <Field label="Trecho de prompt de imagem (inglês, opcional)">
                <Input value={draft.promptHint} onChange={(e) => setDraft({ ...draft, promptHint: e.target.value })} />
              </Field>
            )}
            <Field label="Tags (separadas por vírgula)">
              <Input value={draft.tags} onChange={(e) => setDraft({ ...draft, tags: e.target.value })} />
            </Field>
            {draft.id && <SkillExamples skill={skills.find((s) => s.id === draft.id)} />}
            <div className="flex justify-between gap-2">
              {draft.id ? (
                <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={remove}>
                  Excluir
                </Button>
              ) : (
                <span />
              )}
              <Button variant="primary" onClick={save} disabled={!draft.name.trim()}>
                Salvar
              </Button>
            </div>
          </div>
        )}
      </Modal>
      <StoryModal open={storyOpen} onClose={() => setStoryOpen(false)} skillIds={selected} />
      <StyleModal open={styleOpen} onClose={() => setStyleOpen(false)} skillIds={selected} />
    </div>
  );
}

function SkillExamples({ skill }: { skill?: Skill }) {
  if (!skill?.examples.length) return null;
  return (
    <div className="text-xs text-muted">
      <div className="mb-1 font-medium text-fg">Vista em</div>
      <ul className="list-disc space-y-0.5 pl-5">
        {skill.examples.map((e, i) => (
          <li key={i}>
            {e.title}
            {e.note ? ` — ${e.note}` : ''}
          </li>
        ))}
      </ul>
    </div>
  );
}

function StoryModal({ open, onClose, skillIds }: { open: boolean; onClose: () => void; skillIds: string[] }) {
  const nav = useNavigate();
  const project = useCurrentProject();
  const settings = useApp((s) => s.settings);
  const [providerId, setProviderId] = useState(settings?.defaultChatProvider ?? 'anthropic');
  const [model, setModel] = useState(settings?.defaultChatModel ?? '');
  const [premise, setPremise] = useState('');
  const [title, setTitle] = useState('');
  const [referenceId, setReferenceId] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const [storyId, setStoryId] = useState<string | null>(null);
  const { data: refs } = useLoad(() => (project && open ? api<ReferenceVideo[]>('references.list', { projectId: project.id }) : Promise.resolve([])), [project?.id, open], [] as ReferenceVideo[]);
  const analyzed = refs.filter((r) => r.profile);
  const start = async () => {
    if (!project) return;
    try {
      const job = await withCostConfirm<Job, 'skills.createStory'>('skills.createStory', {
        projectId: project.id,
        skillIds,
        referenceId: referenceId || null,
        providerId,
        model,
        premise,
        title: title.trim() || undefined,
      });
      if (job) setJobId(job.id);
    } catch (err) {
      reportError(err);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={`Nova história com ${skillIds.length} skill(s)`} width="max-w-xl">
      {!project ? (
        <p className="text-sm text-muted">Selecione ou crie um projeto primeiro.</p>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-muted">A história vai para o projeto “{project.name}”, em Histórias e roteiros.</p>
          <Field label="Sobre o que é a sua história?">
            <Textarea rows={3} value={premise} onChange={(e) => setPremise(e.target.value)} />
          </Field>
          <Field label="Título (opcional)">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Manter a duração e as cenas de um vídeo de referência (opcional)">
            <Select value={referenceId} onChange={(e) => setReferenceId(e.target.value)}>
              <option value="">Não — a IA define a duração</option>
              {analyzed.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </Select>
          </Field>
          <ChatModelPicker
            providerId={providerId}
            model={model}
            onChange={(p, m) => {
              setProviderId(p);
              setModel(m);
            }}
            stacked
          />
          {jobId && (
            <JobInline
              jobId={jobId}
              onDone={(j) => {
                const id = (j.result as { storyId?: string } | null)?.storyId;
                if (j.status === 'succeeded' && id) setStoryId(id);
              }}
            />
          )}
          <div className="flex justify-end gap-2">
            {storyId && (
              <Button onClick={() => nav(`/stories?id=${storyId}`)} variant="primary">
                Abrir história
              </Button>
            )}
            {!storyId && (
              <Button variant="primary" icon={<BookOpen className="h-4 w-4" />} onClick={start} disabled={!model || !!jobId}>
                Criar história
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

function StyleModal({ open, onClose, skillIds }: { open: boolean; onClose: () => void; skillIds: string[] }) {
  const project = useCurrentProject();
  const toast = useApp((s) => s.toast);
  const refreshProjects = useApp((s) => s.refreshProjects);
  const [name, setName] = useState('Meu estilo de skills');
  const [apply, setApply] = useState(true);
  const create = async () => {
    try {
      await api('skills.createStyle', { ids: skillIds, name, projectId: apply && project ? project.id : null });
      if (apply) await refreshProjects();
      toast({ kind: 'success', title: 'Estilo criado', detail: 'Veja e ajuste em Estilos visuais.' });
      onClose();
    } catch (err) {
      reportError(err);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Criar estilo visual com as skills">
      <div className="space-y-3">
        <p className="text-xs text-muted">Usa as skills de animação e design selecionadas (as de áudio são ignoradas aqui). Sem custo.</p>
        <Field label="Nome do estilo">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        {project && <Toggle checked={apply} onChange={setApply} label={`Aplicar ao projeto “${project.name}”`} />}
        <div className="flex justify-end">
          <Button variant="primary" onClick={create} disabled={!name.trim()} icon={<Palette className="h-4 w-4" />}>
            Criar estilo
          </Button>
        </div>
      </div>
    </Modal>
  );
}
