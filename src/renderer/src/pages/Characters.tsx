import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Users, Plus, Trash2, Globe2, History, ImagePlus, X, BookMarked } from 'lucide-react';
import type { Asset, Character, WorldEntry, WorldEntryKind } from '@shared/types';
import { WORLD_ENTRY_KINDS } from '@shared/types';
import { api } from '../lib/api';
import { useAutosave, useLoad, saveStateLabel } from '../lib/hooks';
import { reportError } from '../store/app';
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Spinner, Tabs, Textarea, Toggle, cx } from '../components/ui';
import { MediaThumb, ProjectGate, useAssets } from '../components/common';
import { AssetPicker } from '../components/AssetPicker';
import { AssistPanel } from '../components/AssistPanel';
import { VersionsPanel } from '../components/VersionsPanel';
import { confirmDialog } from '../components/dialogs';

const KIND_LABEL: Record<WorldEntryKind, string> = { rule: 'Regra', fact: 'Fato', location: 'Local', timeline: 'Linha do tempo', relationship: 'Relação', lore: 'Mitologia / lore' };

export function CharactersPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as 'characters' | 'world') ?? 'characters';
  return (
    <ProjectGate>
      {(projectId) => (
        <div className="flex h-full min-h-0 flex-col">
          <PageHeader
            icon={<Users className="h-5 w-5" />}
            title="Personagens e universo"
            subtitle="Fichas consistentes e fatos canônicos usados como contexto pela IA"
            actions={
              <Tabs
                value={tab}
                onChange={(t) => setParams({ tab: t })}
                items={[
                  { id: 'characters', label: 'Personagens', icon: <Users className="h-3.5 w-3.5" /> },
                  { id: 'world', label: 'Universo', icon: <Globe2 className="h-3.5 w-3.5" /> },
                ]}
              />
            }
          />
          {tab === 'characters' ? <CharactersTab projectId={projectId} /> : <WorldTab projectId={projectId} />}
        </div>
      )}
    </ProjectGate>
  );
}

function CharactersTab({ projectId }: { projectId: string }) {
  const { data: chars, setData, loading } = useLoad(() => api<Character[]>('characters.list', { projectId }), [projectId], [] as Character[]);
  const [selected, setSelected] = useState<string | null>(null);
  const [newName, setNewName] = useState<string | null>(null);
  const current = chars.find((c) => c.id === (selected ?? chars[0]?.id)) ?? null;

  const create = async () => {
    if (!newName?.trim()) return;
    try {
      const c = await api<Character>('characters.create', { projectId, name: newName.trim() });
      setData([...chars, c]);
      setSelected(c.id);
      setNewName(null);
    } catch (err) {
      reportError(err);
    }
  };

  if (loading) return <Spinner />;
  return (
    <>
      {chars.length === 0 ? (
        <Empty icon={<Users className="h-8 w-8" />} title="Nenhum personagem" action={<Button variant="primary" onClick={() => setNewName('')}>Criar personagem</Button>}>
          Defina aparência e uma descrição visual fixa para manter o personagem igual em todas as imagens.
        </Empty>
      ) : (
        <div className="flex min-h-0 flex-1 gap-4">
          <div className="w-56 shrink-0 space-y-1 overflow-y-auto">
            <Button className="mb-2 w-full justify-center" onClick={() => setNewName('')} icon={<Plus className="h-4 w-4" />}>
              Novo personagem
            </Button>
            {chars.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelected(c.id)}
                className={cx('w-full rounded-lg px-3 py-2 text-left text-sm', c.id === current?.id ? 'bg-elev' : 'text-muted hover:bg-panel-2 hover:text-fg')}
              >
                <div className="truncate font-medium">{c.name}</div>
                <div className="truncate text-[11px] text-faint">{c.role || '—'}</div>
              </button>
            ))}
          </div>
          {current && (
            <CharacterEditor
              key={current.id}
              character={current}
              projectId={projectId}
              onSaved={(c) => setData(chars.map((x) => (x.id === c.id ? c : x)))}
              onDeleted={() => {
                setData(chars.filter((x) => x.id !== current.id));
                setSelected(null);
              }}
            />
          )}
        </div>
      )}
      <Modal
        open={newName !== null}
        onClose={() => setNewName(null)}
        title="Novo personagem"
        footer={
          <>
            <Button onClick={() => setNewName(null)}>Cancelar</Button>
            <Button variant="primary" disabled={!newName?.trim()} onClick={create}>
              Criar
            </Button>
          </>
        }
      >
        <Field label="Nome">
          <Input value={newName ?? ''} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} maxLength={200} />
        </Field>
      </Modal>
    </>
  );
}

function CharacterEditor({ character, projectId, onSaved, onDeleted }: { character: Character; projectId: string; onSaved: (c: Character) => void; onDeleted: () => void }) {
  const [c, setC] = useState(character);
  const [tab, setTab] = useState<'sheet' | 'versions'>('sheet');
  const [pickRefs, setPickRefs] = useState(false);
  const autosave = useAutosave(c, async (v) => {
    const { name, role, description, personality, appearance, wardrobe, notes, visualPrompt, referenceAssetIds } = v;
    onSaved(await api<Character>('characters.update', { id: v.id, patch: { name: name.trim() || 'Sem nome', role, description, personality, appearance, wardrobe, notes, visualPrompt, referenceAssetIds } }));
  });
  const set = <K extends keyof Character>(k: K, v: Character[K]) => setC({ ...c, [k]: v });
  const { assets: images } = useAssets(projectId, 'image');
  const refs = images.filter((a) => c.referenceAssetIds.includes(a.id));

  const remove = async () => {
    if (!(await confirmDialog({ title: 'Excluir personagem', message: `Excluir "${c.name}" e o histórico de versões? Cenas que o citam deixam de referenciá-lo.`, danger: true, confirmLabel: 'Excluir' }))) return;
    try {
      await api('characters.delete', { id: c.id });
      onDeleted();
    } catch (err) {
      reportError(err);
    }
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-center gap-2">
          <Input aria-label="Nome" value={c.name} onChange={(e) => set('name', e.target.value)} className="h-10 max-w-sm text-base font-semibold" />
          <Input aria-label="Papel" value={c.role} onChange={(e) => set('role', e.target.value)} placeholder="Papel (protagonista, narrador…)" className="max-w-xs" />
          <span className="text-xs text-faint">{saveStateLabel(autosave.state)}</span>
          <div className="ml-auto flex gap-2">
            <Tabs value={tab} onChange={setTab} items={[{ id: 'sheet', label: 'Ficha' }, { id: 'versions', label: 'Versões', icon: <History className="h-3.5 w-3.5" /> }]} />
            <Button variant="danger" size="icon" aria-label="Excluir personagem" onClick={remove}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {tab === 'versions' ? (
            <VersionsPanel entityType="character" entityId={c.id} onRestored={() => api<Character[]>('characters.list', { projectId }).then((l) => { const x = l.find((y) => y.id === c.id); if (x) { setC(x); onSaved(x); autosave.reset(); } })} />
          ) : (
            <div className="space-y-3">
              <Field label="Descrição visual fixa (inglês, curta — usada em todos os prompts de imagem)" hint="Ex.: “man in his 40s, short gray beard, round glasses, brown leather jacket”. Repetir a mesma descrição mantém o personagem consistente.">
                <Textarea value={c.visualPrompt} onChange={(e) => set('visualPrompt', e.target.value)} rows={2} className="font-mono text-xs" />
              </Field>
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="Aparência">
                  <Textarea value={c.appearance} onChange={(e) => set('appearance', e.target.value)} rows={4} />
                </Field>
                <Field label="Vestuário">
                  <Textarea value={c.wardrobe} onChange={(e) => set('wardrobe', e.target.value)} rows={4} />
                </Field>
                <Field label="Personalidade">
                  <Textarea value={c.personality} onChange={(e) => set('personality', e.target.value)} rows={4} />
                </Field>
                <Field label="Descrição / história">
                  <Textarea value={c.description} onChange={(e) => set('description', e.target.value)} rows={4} />
                </Field>
              </div>
              <Field label="Notas">
                <Textarea value={c.notes} onChange={(e) => set('notes', e.target.value)} rows={4} />
              </Field>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-medium text-muted">Imagens de referência (usadas quando o provedor aceita referência)</span>
                  <Button size="sm" onClick={() => setPickRefs(true)} icon={<ImagePlus className="h-3.5 w-3.5" />}>
                    Escolher
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {refs.map((a) => (
                    <div key={a.id} className="group relative h-24 w-24 overflow-hidden rounded-lg border border-line">
                      <MediaThumb asset={a} />
                      <button
                        type="button"
                        aria-label="Remover referência"
                        className="absolute right-1 top-1 rounded bg-black/60 p-0.5 opacity-0 group-hover:opacity-100"
                        onClick={() => set('referenceAssetIds', c.referenceAssetIds.filter((x) => x !== a.id))}
                      >
                        <X className="h-3.5 w-3.5 text-white" />
                      </button>
                    </div>
                  ))}
                  {!refs.length && <p className="text-xs text-faint">Nenhuma referência.</p>}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      <aside className="w-80 shrink-0 overflow-y-auto">
        <Card title="Assistente">
          <AssistPanel
            compact
            projectId={projectId}
            tasks={['character', 'visual_prompt', 'dialogue', 'continuity', 'free']}
            getInput={() =>
              [`Nome: ${c.name}`, c.role && `Papel: ${c.role}`, c.description && `Descrição: ${c.description}`, c.personality && `Personalidade: ${c.personality}`, c.appearance && `Aparência: ${c.appearance}`, c.wardrobe && `Vestuário: ${c.wardrobe}`]
                .filter(Boolean)
                .join('\n')
            }
            contextRefs={[{ type: 'project', id: projectId }]}
            onAppend={(t) => set('notes', c.notes ? `${c.notes}\n\n${t}` : t)}
          />
          <p className="mt-2 text-[11px] text-faint">“Acrescentar” adiciona o resultado às Notas; copie a descrição visual sugerida para o campo fixo.</p>
        </Card>
      </aside>
      {pickRefs && (
        <AssetPicker
          assets={images}
          selected={c.referenceAssetIds}
          max={6}
          onClose={() => setPickRefs(false)}
          onConfirm={(ids) => {
            set('referenceAssetIds', ids);
            setPickRefs(false);
          }}
        />
      )}
    </div>
  );
}

function WorldTab({ projectId }: { projectId: string }) {
  const { data: entries, setData, loading } = useLoad(() => api<WorldEntry[]>('world.list', { projectId }), [projectId], [] as WorldEntry[]);
  const [filter, setFilter] = useState<WorldEntryKind | 'all'>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState<{ kind: WorldEntryKind; title: string } | null>(null);
  const visible = entries.filter((e) => filter === 'all' || e.kind === filter);
  const current = entries.find((e) => e.id === selected) ?? null;

  const create = async () => {
    if (!creating?.title.trim()) return;
    try {
      const e = await api<WorldEntry>('world.create', { projectId, kind: creating.kind, title: creating.title.trim() });
      setData([...entries, e]);
      setSelected(e.id);
      setCreating(null);
    } catch (err) {
      reportError(err);
    }
  };

  if (loading) return <Spinner />;
  return (
    <div className="flex min-h-0 flex-1 gap-4">
      <div className="w-72 shrink-0 space-y-2 overflow-y-auto">
        <Button className="w-full justify-center" onClick={() => setCreating({ kind: 'fact', title: '' })} icon={<Plus className="h-4 w-4" />}>
          Nova entrada
        </Button>
        <Select aria-label="Filtrar tipo" value={filter} onChange={(e) => setFilter(e.target.value as WorldEntryKind | 'all')}>
          <option value="all">Todos os tipos</option>
          {WORLD_ENTRY_KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </Select>
        {visible.map((e) => (
          <button
            key={e.id}
            type="button"
            onClick={() => setSelected(e.id)}
            className={cx('w-full rounded-lg px-3 py-2 text-left text-sm', e.id === selected ? 'bg-elev' : 'text-muted hover:bg-panel-2 hover:text-fg')}
          >
            <div className="flex items-center gap-1.5">
              <span className="flex-1 truncate font-medium">{e.title}</span>
              {e.canonical && <BookMarked className="h-3.5 w-3.5 text-accent" aria-label="Canônico" />}
            </div>
            <div className="text-[11px] text-faint">{KIND_LABEL[e.kind]}</div>
          </button>
        ))}
        {!visible.length && <p className="px-1 text-xs text-muted">Nenhuma entrada. Registre regras, fatos, locais e a linha do tempo para a IA respeitar.</p>}
      </div>
      <div className="min-w-0 flex-1">
        {current ? (
          <WorldEditor
            key={current.id}
            entry={current}
            onSaved={(e) => setData(entries.map((x) => (x.id === e.id ? e : x)))}
            onDeleted={() => {
              setData(entries.filter((x) => x.id !== current.id));
              setSelected(null);
            }}
          />
        ) : (
          <Empty icon={<Globe2 className="h-8 w-8" />} title="Universo da história">
            Entradas marcadas como <strong>canônicas</strong> são tratadas como fatos obrigatórios pela IA e usadas na verificação de continuidade.
          </Empty>
        )}
      </div>
      <Modal
        open={!!creating}
        onClose={() => setCreating(null)}
        title="Nova entrada do universo"
        footer={
          <>
            <Button onClick={() => setCreating(null)}>Cancelar</Button>
            <Button variant="primary" disabled={!creating?.title.trim()} onClick={create}>
              Criar
            </Button>
          </>
        }
      >
        {creating && (
          <div className="space-y-3">
            <Field label="Tipo">
              <Select value={creating.kind} onChange={(e) => setCreating({ ...creating, kind: e.target.value as WorldEntryKind })}>
                {WORLD_ENTRY_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Título">
              <Input value={creating.title} onChange={(e) => setCreating({ ...creating, title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && create()} />
            </Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

function WorldEditor({ entry, onSaved, onDeleted }: { entry: WorldEntry; onSaved: (e: WorldEntry) => void; onDeleted: () => void }) {
  const [e, setE] = useState(entry);
  useEffect(() => setE(entry), [entry.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const autosave = useAutosave(e, async (v) => {
    onSaved(await api<WorldEntry>('world.update', { id: v.id, patch: { kind: v.kind, title: v.title.trim() || 'Sem título', content: v.content, canonical: v.canonical } }));
  });
  const remove = async () => {
    if (!(await confirmDialog({ title: 'Excluir entrada', message: `Excluir "${e.title}"?`, danger: true, confirmLabel: 'Excluir' }))) return;
    try {
      await api('world.delete', { id: e.id });
      onDeleted();
    } catch (err) {
      reportError(err);
    }
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Input aria-label="Título" value={e.title} onChange={(x) => setE({ ...e, title: x.target.value })} className="flex-1 font-medium" />
        <Select aria-label="Tipo" value={e.kind} onChange={(x) => setE({ ...e, kind: x.target.value as WorldEntryKind })} className="w-44">
          {WORLD_ENTRY_KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </Select>
        <span className="text-xs text-faint">{saveStateLabel(autosave.state)}</span>
        <Button variant="danger" size="icon" aria-label="Excluir" onClick={remove}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      <div className="rounded-lg border border-line bg-panel p-3">
        <Toggle checked={e.canonical} onChange={(v) => setE({ ...e, canonical: v })} label="Fato canônico (a IA deve respeitar e a verificação de continuidade usa como referência)" />
      </div>
      <Textarea aria-label="Conteúdo" value={e.content} onChange={(x) => setE({ ...e, content: x.target.value })} rows={18} />
    </div>
  );
}
