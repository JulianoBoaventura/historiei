import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { FolderKanban, Plus, Copy, Archive, ArchiveRestore, Trash2, Pencil, FolderOpen, Download, Search, Star, Upload } from 'lucide-react';
import type { Asset, AspectRatio, Project } from '@shared/types';
import { ASPECT_RATIOS } from '@shared/types';
import { api, formatBytes, formatDate, formatMs, relativeTime } from '../lib/api';
import { useLoad, useStyles, norm, useDebounced } from '../lib/hooks';
import { useApp, reportError } from '../store/app';
import { Badge, Button, Empty, Field, Input, Modal, PageHeader, Select, Spinner, Tabs, Textarea, cx } from '../components/ui';
import { MediaThumb, ProjectGate, FilteredEmpty } from '../components/common';
import { confirmDialog } from '../components/dialogs';
import { useShallow } from 'zustand/react/shallow';

export function LibraryPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'media' ? 'media' : 'projects';
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        icon={<FolderKanban className="h-5 w-5" />}
        title="Biblioteca"
        subtitle="Projetos e todos os arquivos de mídia"
        actions={<Tabs value={tab} onChange={(t) => setParams({ tab: t })} items={[{ id: 'projects', label: 'Projetos' }, { id: 'media', label: 'Mídias do projeto' }]} />}
      />
      {tab === 'projects' ? <ProjectsTab openNew={params.get('new') === '1'} clearNew={() => setParams({})} /> : <ProjectGate>{(id) => <MediaTab projectId={id} />}</ProjectGate>}
    </div>
  );
}

type Form = { id?: string; name: string; description: string; tags: string; aspectRatio: AspectRatio; styleId: string };

function ProjectsTab({ openNew, clearNew }: { openNew: boolean; clearNew: () => void }) {
  const { refreshProjects, setCurrentProject, currentProjectId, toast } = useApp(useShallow((s) => ({ refreshProjects: s.refreshProjects, setCurrentProject: s.setCurrentProject, currentProjectId: s.currentProjectId, toast: s.toast })));
  const nav = useNavigate();
  const [showArchived, setShowArchived] = useState(false);
  const { data: projects, loading, reload } = useLoad(() => api<Project[]>('projects.list', { includeArchived: showArchived }), [showArchived], [] as Project[]);
  const { data: styles } = useStyles();
  const [form, setForm] = useState<Form | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    if (openNew) {
      setForm({ name: '', description: '', tags: '', aspectRatio: '9:16', styleId: '' });
      clearNew();
    }
  }, [openNew, clearNew]);

  const after = async () => {
    await reload();
    await refreshProjects();
  };
  const save = async () => {
    if (!form) return;
    const body = { name: form.name.trim(), description: form.description, tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean), aspectRatio: form.aspectRatio, styleId: form.styleId || null };
    try {
      if (form.id) await api('projects.update', { id: form.id, patch: body });
      else {
        const p = await api<Project>('projects.create', body);
        setCurrentProject(p.id);
      }
      setForm(null);
      await after();
    } catch (err) {
      reportError(err);
    }
  };
  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      toast({ kind: 'success', title: msg });
      await after();
    } catch (err) {
      reportError(err);
    }
  };
  const remove = async (p: Project) => {
    const ok = await confirmDialog({
      title: 'Excluir projeto permanentemente',
      message: `Isto apaga "${p.name}" com histórias, personagens, conversas, composições, publicações e TODOS os arquivos de mídia do projeto.\n\nConsidere arquivar ou fazer um backup antes. Esta ação não pode ser desfeita.`,
      danger: true,
      confirmLabel: 'Excluir definitivamente',
      typeToConfirm: p.name,
    });
    if (ok) await act(() => api('projects.delete', { id: p.id, confirmName: p.name }), 'Projeto excluído');
  };

  const nq = norm(q.trim());
  const visible = projects.filter((p) => !nq || norm(`${p.name} ${p.description} ${p.tags.join(' ')}`).includes(nq));

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-72">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-faint" />
          <Input aria-label="Buscar projetos" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar projetos…" className="pl-8" />
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Mostrar arquivados
        </label>
        <Button variant="primary" className="ml-auto" onClick={() => setForm({ name: '', description: '', tags: '', aspectRatio: '9:16', styleId: '' })} icon={<Plus className="h-4 w-4" />}>
          Novo projeto
        </Button>
      </div>
      {loading ? (
        <Spinner />
      ) : visible.length === 0 && q.trim() ? (
        <FilteredEmpty onClear={() => setQ('')} />
      ) : visible.length === 0 ? (
        <Empty icon={<FolderKanban className="h-8 w-8" />} title="Nenhum projeto" action={<Button variant="primary" onClick={() => setForm({ name: '', description: '', tags: '', aspectRatio: '9:16', styleId: '' })}>Criar projeto</Button>} />
      ) : (
        <div className="grid gap-3 overflow-y-auto md:grid-cols-2 xl:grid-cols-3">
          {visible.map((p) => (
            <div key={p.id} className={cx('rounded-xl border bg-panel p-4', p.id === currentProjectId ? 'border-accent' : 'border-line', p.status === 'archived' && 'opacity-70')}>
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  className="min-w-0 text-left"
                  onClick={() => {
                    setCurrentProject(p.id);
                    nav('/stories');
                  }}
                >
                  <div className="truncate font-semibold">{p.name}</div>
                  <div className="mt-0.5 line-clamp-2 text-xs text-muted">{p.description || 'Sem descrição'}</div>
                </button>
                <div className="flex shrink-0 gap-1">
                  <Badge>{p.aspectRatio}</Badge>
                  {p.status === 'archived' && <Badge tone="warn">arquivado</Badge>}
                </div>
              </div>
              {p.tags.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {p.tags.map((t) => (
                    <Badge key={t} tone="blue">
                      {t}
                    </Badge>
                  ))}
                </div>
              )}
              <div className="mt-3 flex items-center gap-1 border-t border-line pt-2">
                <span className="flex-1 text-[11px] text-faint">Atualizado {relativeTime(p.updatedAt)}</span>
                <Button size="icon" variant="ghost" aria-label="Editar" title="Editar" onClick={() => setForm({ id: p.id, name: p.name, description: p.description, tags: p.tags.join(', '), aspectRatio: p.aspectRatio, styleId: p.styleId ?? '' })}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button size="icon" variant="ghost" aria-label="Duplicar" title="Duplicar (sem arquivos de mídia)" onClick={() => act(() => api('projects.duplicate', { id: p.id }), 'Projeto duplicado')}>
                  <Copy className="h-3.5 w-3.5" />
                </Button>
                {p.status === 'active' ? (
                  <Button size="icon" variant="ghost" aria-label="Arquivar" title="Arquivar" onClick={() => act(() => api('projects.archive', { id: p.id }), 'Projeto arquivado')}>
                    <Archive className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button size="icon" variant="ghost" aria-label="Restaurar" title="Restaurar" onClick={() => act(() => api('projects.restore', { id: p.id }), 'Projeto restaurado')}>
                    <ArchiveRestore className="h-3.5 w-3.5" />
                  </Button>
                )}
                <Button size="icon" variant="ghost" aria-label="Excluir" title="Excluir" onClick={() => remove(p)}>
                  <Trash2 className="h-3.5 w-3.5 text-err" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      {form && (
        <Modal
          open
          onClose={() => setForm(null)}
          title={form.id ? 'Editar projeto' : 'Novo projeto'}
          footer={
            <>
              <Button onClick={() => setForm(null)}>Cancelar</Button>
              <Button variant="primary" disabled={!form.name.trim()} onClick={save}>
                {form.id ? 'Salvar' : 'Criar'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="Nome">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={200} />
            </Field>
            <Field label="Descrição">
              <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} />
            </Field>
            <Field label="Tags (separadas por vírgula)">
              <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Formato principal">
                <Select value={form.aspectRatio} onChange={(e) => setForm({ ...form, aspectRatio: e.target.value as AspectRatio })}>
                  {ASPECT_RATIOS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Estilo visual">
                <Select value={form.styleId} onChange={(e) => setForm({ ...form, styleId: e.target.value })}>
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
      )}
    </>
  );
}

function MediaTab({ projectId }: { projectId: string }) {
  const toast = useApp((s) => s.toast);
  const [kind, setKind] = useState<Asset['kind'] | ''>('');
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search.trim(), 250);
  const { data: assets, setData, loading, reload } = useLoad(() => api<Asset[]>('assets.list', { projectId, kind: kind || undefined, search: debounced || undefined }), [projectId, kind, debounced], [] as Asset[]);
  const filtered = !!kind || !!debounced;
  const total = assets.reduce((s, a) => s + a.sizeBytes, 0);

  const remove = async (a: Asset) => {
    if (!(await confirmDialog({ title: 'Excluir arquivo', message: `Excluir "${a.title}" do projeto e do disco? Arquivos usados em composições não podem ser excluídos.`, danger: true, confirmLabel: 'Excluir' }))) return;
    try {
      await api('assets.delete', { id: a.id });
      setData((xs) => xs.filter((x) => x.id !== a.id));
    } catch (err) {
      reportError(err);
    }
  };
  const toggleFav = async (a: Asset) => {
    try {
      const u = await api<Asset>('assets.update', { id: a.id, patch: { favorite: !a.favorite } });
      setData((xs) => xs.map((x) => (x.id === u.id ? u : x)));
    } catch (err) {
      reportError(err);
    }
  };

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-faint" />
          <Input aria-label="Buscar mídias" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por título ou tag…" className="pl-8" />
        </div>
        <Select aria-label="Tipo" value={kind} onChange={(e) => setKind(e.target.value as Asset['kind'] | '')} className="w-40">
          <option value="">Todos os tipos</option>
          <option value="image">Imagens</option>
          <option value="video">Vídeos</option>
          <option value="audio">Áudios</option>
          <option value="subtitle">Legendas</option>
          <option value="document">Documentos</option>
          <option value="other">Outros</option>
        </Select>
        <span className="text-xs text-muted">
          {assets.length} arquivo(s) · {formatBytes(total)}
        </span>
        <Button
          className="ml-auto"
          onClick={async () => {
            try {
              const r = await api<{ imported: Asset[]; skipped: Array<{ file: string; reason: string }> }>('assets.import', { projectId, kind: 'media' });
              if (r.imported.length) toast({ kind: 'success', title: `${r.imported.length} arquivo(s) importado(s)` });
              if (r.skipped.length) toast({ kind: 'warn', title: `${r.skipped.length} arquivo(s) ignorado(s)`, detail: r.skipped.map((s) => `${s.file}: ${s.reason}`).join('\n') });
              void reload();
            } catch (err) {
              reportError(err);
            }
          }}
          icon={<Upload className="h-4 w-4" />}
        >
          Importar
        </Button>
      </div>
      {loading && !assets.length ? (
        <Spinner />
      ) : assets.length === 0 && filtered ? (
        <FilteredEmpty
          onClear={() => {
            setSearch('');
            setKind('');
          }}
        />
      ) : assets.length === 0 ? (
        <Empty title="Nenhum arquivo" />
      ) : (
        <div className="overflow-y-auto rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-panel text-left text-xs text-muted">
              <tr>
                <th className="w-16 p-2" />
                <th className="p-2">Título</th>
                <th className="p-2">Tipo</th>
                <th className="p-2">Origem</th>
                <th className="p-2">Duração</th>
                <th className="p-2">Tamanho</th>
                <th className="p-2">Criado</th>
                <th className="w-36 p-2" />
              </tr>
            </thead>
            <tbody>
              {assets.map((a) => (
                <tr key={a.id} className="border-t border-line">
                  <td className="p-1.5">
                    <div className="h-12 w-12 overflow-hidden rounded">
                      <MediaThumb asset={a} />
                    </div>
                  </td>
                  <td className="max-w-xs truncate p-2" title={a.title}>
                    {a.title}
                  </td>
                  <td className="p-2">
                    <Badge>{a.kind}</Badge>
                  </td>
                  <td className="p-2 text-xs text-muted">{{ generated: 'IA', imported: 'importado', rendered: 'render', transcribed: 'transcrição' }[a.origin]}</td>
                  <td className="p-2 text-xs">{formatMs(a.durationMs)}</td>
                  <td className="p-2 text-xs">{formatBytes(a.sizeBytes)}</td>
                  <td className="p-2 text-xs text-muted">{formatDate(a.createdAt)}</td>
                  <td className="p-2">
                    <div className="flex justify-end gap-0.5">
                      <Button size="icon" variant="ghost" aria-label="Favoritar" onClick={() => toggleFav(a)}>
                        <Star className={cx('h-3.5 w-3.5', a.favorite && 'fill-warn text-warn')} />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Mostrar na pasta" onClick={() => api('assets.reveal', { id: a.id }).catch(reportError)}>
                        <FolderOpen className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Salvar cópia" onClick={() => api<{ saved: string | null }>('assets.exportCopy', { id: a.id }).then((r) => r.saved && toast({ kind: 'success', title: 'Cópia salva' })).catch(reportError)}>
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => remove(a)}>
                        <Trash2 className="h-3.5 w-3.5 text-err" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
