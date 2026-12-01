import type { Character, Scene, Story, WorldEntry, WorldEntryKind } from '@shared/types';
import { findById, findMany, insertObj, updateObj, type TableSpec } from '../db/mapper';
import { get, run, tx } from '../db/database';
import { newId, nowIso } from '../core/ids';
import { notFound } from '../core/errors';
import { log } from '../core/logger';
import { snapshot, deleteVersionsOf } from './versions';
import { getProject, touchProject } from './projects';

export const STORY_SPEC: TableSpec = { table: 'stories' };
export const SCENE_SPEC: TableSpec = { table: 'scenes', json: ['characterIds'] };
export const CHARACTER_SPEC: TableSpec = { table: 'characters', json: ['referenceAssetIds'] };
export const WORLD_SPEC: TableSpec = { table: 'world_entries', bool: ['canonical'] };

/* --------------------------------- Histórias --------------------------------- */

export function listStories(projectId: string): Story[] {
  return findMany<Story>(STORY_SPEC, 'WHERE project_id = ? ORDER BY updated_at DESC', projectId);
}

export function getStory(id: string): Story {
  const s = findById<Story>(STORY_SPEC, id);
  if (!s) throw notFound('História');
  return s;
}

export function createStory(projectId: string, title: string): Story {
  getProject(projectId);
  const now = nowIso();
  const story: Story = {
    id: newId('sty_'),
    projectId,
    title,
    logline: '',
    synopsis: '',
    genre: '',
    tone: '',
    audience: '',
    themes: '',
    structure: '',
    script: '',
    status: 'idea',
    createdAt: now,
    updatedAt: now,
  };
  insertObj(STORY_SPEC, story as unknown as Record<string, unknown>);
  snapshot('story', story.id, storySnapshot(story), 'user', 'Criação');
  touchProject(projectId);
  log({ category: 'story', action: 'story.create', source: 'user', status: 'ok', projectId, message: `História criada: ${title}` });
  return story;
}

function storySnapshot(s: Story): Record<string, unknown> {
  const { id: _id, createdAt: _c, updatedAt: _u, projectId: _p, ...rest } = s;
  return rest;
}

export function updateStory(
  id: string,
  patch: Partial<Story>,
  opts: { origin?: 'user' | 'ai' | 'autosave' | 'restore'; note?: string } = {},
): Story {
  const cur = getStory(id);
  updateObj(STORY_SPEC, id, { ...patch, updatedAt: nowIso() });
  const next = getStory(id);
  snapshot('story', id, storySnapshot(next), opts.origin ?? 'autosave', opts.note ?? '');
  touchProject(cur.projectId);
  log({
    level: 'debug',
    category: 'story',
    action: 'story.update',
    source: opts.origin === 'ai' ? 'system' : 'user',
    status: 'ok',
    projectId: cur.projectId,
    message: `História atualizada: ${next.title}`,
    details: { fields: Object.keys(patch), origin: opts.origin ?? 'autosave' },
  });
  return next;
}

export function deleteStory(id: string): void {
  const s = getStory(id);
  tx(() => {
    for (const sc of listScenes(id)) deleteVersionsOf('scene', sc.id);
    deleteVersionsOf('story', id);
    run('DELETE FROM stories WHERE id = ?', id);
  });
  log({ level: 'warn', category: 'story', action: 'story.delete', source: 'user', status: 'ok', projectId: s.projectId, message: `História excluída: ${s.title}` });
}

/* ---------------------------------- Cenas ---------------------------------- */

export function listScenes(storyId: string): Scene[] {
  return findMany<Scene>(SCENE_SPEC, 'WHERE story_id = ? ORDER BY position ASC', storyId);
}

export function getScene(id: string): Scene {
  const s = findById<Scene>(SCENE_SPEC, id);
  if (!s) throw notFound('Cena');
  return s;
}

export function createScene(storyId: string, title: string, init: Partial<Scene> = {}): Scene {
  const story = getStory(storyId);
  const pos = (get<{ m: number | null }>('SELECT MAX(position) AS m FROM scenes WHERE story_id = ?', storyId)?.m ?? -1) + 1;
  const now = nowIso();
  const scene: Scene = {
    id: newId('scn_'),
    storyId,
    position: pos,
    title,
    summary: '',
    content: '',
    visualDescription: '',
    narration: '',
    characterIds: [],
    imagePrompt: '',
    negativePrompt: '',
    seed: null,
    cameraFx: 'none',
    styleId: null,
    durationMs: null,
    ...init,
    createdAt: now,
    updatedAt: now,
  };
  insertObj(SCENE_SPEC, scene as unknown as Record<string, unknown>);
  touchProject(story.projectId);
  log({ level: 'debug', category: 'story', action: 'scene.create', source: 'user', status: 'ok', projectId: story.projectId, message: `Cena criada: ${title}` });
  return scene;
}

export function updateScene(id: string, patch: Partial<Scene>, opts: { origin?: 'user' | 'ai' | 'autosave'; note?: string } = {}): Scene {
  const cur = getScene(id);
  updateObj(SCENE_SPEC, id, { ...patch, updatedAt: nowIso() });
  const next = getScene(id);
  const { id: _i, storyId: _s, createdAt: _c, updatedAt: _u, position: _p, ...snap } = next;
  snapshot('scene', id, snap, opts.origin ?? 'autosave', opts.note ?? '');
  touchProject(getStory(cur.storyId).projectId);
  return next;
}

export function deleteScene(id: string): void {
  const sc = getScene(id);
  run('DELETE FROM scenes WHERE id = ?', id);
  deleteVersionsOf('scene', id);
  reorderScenes(sc.storyId, listScenes(sc.storyId).map((s) => s.id));
}

export function reorderScenes(storyId: string, orderedIds: string[]): Scene[] {
  const current = listScenes(storyId).map((s) => s.id);
  const existing = new Set(current);
  // Lista parcial ou com ids repetidos: as cenas não citadas mantêm a ordem relativa, depois das citadas.
  const seen = new Set<string>();
  const order = [...orderedIds.filter((sid) => existing.has(sid) && !seen.has(sid) && seen.add(sid)), ...current.filter((sid) => !seen.has(sid))];
  tx(() => {
    order.forEach((sid, pos) => run('UPDATE scenes SET position = ? WHERE id = ?', pos, sid));
  });
  return listScenes(storyId);
}

/* ------------------------------- Personagens ------------------------------- */

export function listCharacters(projectId: string): Character[] {
  return findMany<Character>(CHARACTER_SPEC, 'WHERE project_id = ? ORDER BY name COLLATE NOCASE', projectId);
}

export function getCharacter(id: string): Character {
  const c = findById<Character>(CHARACTER_SPEC, id);
  if (!c) throw notFound('Personagem');
  return c;
}

export function createCharacter(projectId: string, name: string): Character {
  getProject(projectId);
  const now = nowIso();
  const c: Character = {
    id: newId('chr_'),
    projectId,
    name,
    role: '',
    description: '',
    personality: '',
    appearance: '',
    wardrobe: '',
    notes: '',
    visualPrompt: '',
    referenceAssetIds: [],
    createdAt: now,
    updatedAt: now,
  };
  insertObj(CHARACTER_SPEC, c as unknown as Record<string, unknown>);
  touchProject(projectId);
  log({ category: 'character', action: 'character.create', source: 'user', status: 'ok', projectId, message: `Personagem criado: ${name}` });
  return c;
}

export function updateCharacter(id: string, patch: Partial<Character>, opts: { origin?: 'user' | 'ai' | 'autosave'; note?: string } = {}): Character {
  const cur = getCharacter(id);
  updateObj(CHARACTER_SPEC, id, { ...patch, updatedAt: nowIso() });
  const next = getCharacter(id);
  const { id: _i, projectId: _p, createdAt: _c, updatedAt: _u, ...snap } = next;
  snapshot('character', id, snap, opts.origin ?? 'autosave', opts.note ?? '');
  touchProject(cur.projectId);
  log({
    level: 'debug',
    category: 'character',
    action: 'character.update',
    source: 'user',
    status: 'ok',
    projectId: cur.projectId,
    message: `Personagem atualizado: ${next.name}`,
    details: { fields: Object.keys(patch) },
  });
  return next;
}

export function deleteCharacter(id: string): void {
  const c = getCharacter(id);
  run('DELETE FROM characters WHERE id = ?', id);
  deleteVersionsOf('character', id);
  log({ level: 'warn', category: 'character', action: 'character.delete', source: 'user', status: 'ok', projectId: c.projectId, message: `Personagem excluído: ${c.name}` });
}

/* --------------------------------- Universo --------------------------------- */

export function listWorld(projectId: string): WorldEntry[] {
  return findMany<WorldEntry>(WORLD_SPEC, 'WHERE project_id = ? ORDER BY kind, title COLLATE NOCASE', projectId);
}

export function getWorldEntry(id: string): WorldEntry {
  const w = findById<WorldEntry>(WORLD_SPEC, id);
  if (!w) throw notFound('Item do universo');
  return w;
}

export function createWorldEntry(projectId: string, kind: WorldEntryKind, title: string): WorldEntry {
  getProject(projectId);
  const now = nowIso();
  const w: WorldEntry = { id: newId('wld_'), projectId, kind, title, content: '', canonical: true, createdAt: now, updatedAt: now };
  insertObj(WORLD_SPEC, w as unknown as Record<string, unknown>);
  touchProject(projectId);
  log({ category: 'story', action: 'world.create', source: 'user', status: 'ok', projectId, message: `Item do universo criado: ${title}` });
  return w;
}

export function updateWorldEntry(id: string, patch: Partial<WorldEntry>): WorldEntry {
  const cur = getWorldEntry(id);
  updateObj(WORLD_SPEC, id, { ...patch, updatedAt: nowIso() });
  const next = getWorldEntry(id);
  const { id: _i, projectId: _p, createdAt: _c, updatedAt: _u, ...snap } = next;
  snapshot('world', id, snap, 'autosave');
  touchProject(cur.projectId);
  return next;
}

export function deleteWorldEntry(id: string): void {
  const w = getWorldEntry(id);
  run('DELETE FROM world_entries WHERE id = ?', id);
  deleteVersionsOf('world', id);
  log({ level: 'warn', category: 'story', action: 'world.delete', source: 'user', status: 'ok', projectId: w.projectId, message: `Item do universo excluído: ${w.title}` });
}

/* ------------------------------- Exportação ------------------------------- */

export function exportStory(id: string, format: 'md' | 'txt' | 'fountain' | 'json'): { fileName: string; content: string } {
  const s = getStory(id);
  const scenes = listScenes(id);
  const safe = s.title.replace(/[^\p{L}\p{N}\- _]/gu, '').trim().replace(/\s+/g, '_') || 'historia';
  if (format === 'json') {
    return { fileName: `${safe}.json`, content: JSON.stringify({ story: s, scenes }, null, 2) };
  }
  if (format === 'fountain') {
    const lines = [`Title: ${s.title}`, `Notes: ${s.logline}`, '', ''];
    for (const sc of scenes) {
      lines.push(`.${(sc.title || 'CENA').toUpperCase()}`, '');
      if (sc.visualDescription) lines.push(sc.visualDescription, '');
      if (sc.content) lines.push(sc.content, '');
      if (sc.narration) lines.push('NARRADOR (V.O.)', sc.narration, '');
    }
    if (!scenes.length && s.script) lines.push(s.script);
    return { fileName: `${safe}.fountain`, content: lines.join('\n') };
  }
  const md = format === 'md';
  const h = (lvl: number, t: string) => (md ? `${'#'.repeat(lvl)} ${t}` : t.toUpperCase());
  const parts = [h(1, s.title)];
  if (s.logline) parts.push(md ? `> ${s.logline}` : s.logline);
  const meta = [
    ['Gênero', s.genre],
    ['Tom', s.tone],
    ['Público', s.audience],
    ['Temas', s.themes],
  ].filter(([, v]) => v);
  if (meta.length) parts.push(meta.map(([k, v]) => (md ? `- **${k}:** ${v}` : `${k}: ${v}`)).join('\n'));
  if (s.synopsis) parts.push(h(2, 'Sinopse'), s.synopsis);
  if (s.structure) parts.push(h(2, 'Estrutura'), s.structure);
  if (s.script) parts.push(h(2, 'Roteiro'), s.script);
  if (scenes.length) {
    parts.push(h(2, 'Cenas'));
    scenes.forEach((sc, i) => {
      parts.push(h(3, `${i + 1}. ${sc.title}`));
      if (sc.summary) parts.push(sc.summary);
      if (sc.visualDescription) parts.push(md ? `*Visual:* ${sc.visualDescription}` : `Visual: ${sc.visualDescription}`);
      if (sc.content) parts.push(sc.content);
      if (sc.narration) parts.push(md ? `*Narração:* ${sc.narration}` : `Narração: ${sc.narration}`);
    });
  }
  return { fileName: `${safe}.${format}`, content: parts.join('\n\n') + '\n' };
}
