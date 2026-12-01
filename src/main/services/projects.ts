import type { AspectRatio, Project } from '@shared/types';
import { all, get, run, tx, parseJson } from '../db/database';
import { newId, nowIso } from '../core/ids';
import { AppError, notFound } from '../core/errors';
import { log } from '../core/logger';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { getPaths } from '../core/paths';

interface Row {
  id: string;
  name: string;
  description: string;
  tags: string;
  status: Project['status'];
  style_id: string | null;
  aspect_ratio: AspectRatio;
  created_at: string;
  updated_at: string;
}

const toProject = (r: Row): Project => ({
  id: r.id,
  name: r.name,
  description: r.description,
  tags: parseJson(r.tags, []),
  status: r.status,
  styleId: r.style_id,
  aspectRatio: r.aspect_ratio,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function listProjects(includeArchived: boolean): Project[] {
  const sql = includeArchived
    ? 'SELECT * FROM projects ORDER BY updated_at DESC'
    : "SELECT * FROM projects WHERE status = 'active' ORDER BY updated_at DESC";
  return all<Row>(sql).map(toProject);
}

export function getProject(id: string): Project {
  const r = get<Row>('SELECT * FROM projects WHERE id = ?', id);
  if (!r) throw notFound('Projeto');
  return toProject(r);
}

export function createProject(input: {
  name: string;
  description: string;
  tags: string[];
  styleId: string | null;
  aspectRatio: AspectRatio;
}): Project {
  const id = newId('prj_');
  const now = nowIso();
  run(
    'INSERT INTO projects (id, name, description, tags, status, style_id, aspect_ratio, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id,
    input.name,
    input.description,
    JSON.stringify(input.tags),
    'active',
    input.styleId,
    input.aspectRatio,
    now,
    now,
  );
  log({ category: 'project', action: 'project.create', source: 'user', status: 'ok', projectId: id, message: `Projeto criado: ${input.name}` });
  return getProject(id);
}

export function updateProject(id: string, patch: Partial<Omit<Project, 'id' | 'createdAt' | 'updatedAt' | 'status'>>): Project {
  const cur = getProject(id);
  const next = { ...cur, ...patch };
  run(
    'UPDATE projects SET name = ?, description = ?, tags = ?, style_id = ?, aspect_ratio = ?, updated_at = ? WHERE id = ?',
    next.name,
    next.description,
    JSON.stringify(next.tags),
    next.styleId,
    next.aspectRatio,
    nowIso(),
    id,
  );
  log({
    category: 'project',
    action: 'project.update',
    source: 'user',
    status: 'ok',
    projectId: id,
    message: `Projeto atualizado: ${next.name}`,
    details: { fields: Object.keys(patch) },
  });
  return getProject(id);
}

export function touchProject(id: string): void {
  run('UPDATE projects SET updated_at = ? WHERE id = ?', nowIso(), id);
}

export function setProjectStatus(id: string, status: Project['status']): Project {
  const p = getProject(id);
  run('UPDATE projects SET status = ?, updated_at = ? WHERE id = ?', status, nowIso(), id);
  log({
    category: 'project',
    action: status === 'archived' ? 'project.archive' : 'project.restore',
    source: 'user',
    status: 'ok',
    projectId: id,
    message: `Projeto ${status === 'archived' ? 'arquivado' : 'restaurado'}: ${p.name}`,
  });
  return getProject(id);
}

/** Exclusão definitiva: exige digitar o nome do projeto como confirmação. */
export function deleteProject(id: string, confirmName: string): void {
  const p = getProject(id);
  if (confirmName.trim() !== p.name.trim()) {
    throw new AppError('CONFIRMATION_REQUIRED', 'Para excluir, digite exatamente o nome do projeto.');
  }
  run('DELETE FROM projects WHERE id = ?', id);
  rmSync(join(getPaths().media, id), { recursive: true, force: true });
  log({
    level: 'warn',
    category: 'project',
    action: 'project.delete',
    source: 'user',
    status: 'ok',
    projectId: id,
    message: `Projeto excluído definitivamente: ${p.name}`,
  });
}

/** Duplica o projeto com histórias, cenas, personagens e universo (mídias não são copiadas). */
export function duplicateProject(id: string): Project {
  const src = getProject(id);
  const newPid = newId('prj_');
  const now = nowIso();
  tx(() => {
    run(
      'INSERT INTO projects (id, name, description, tags, status, style_id, aspect_ratio, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      newPid,
      `${src.name} (cópia)`,
      src.description,
      JSON.stringify(src.tags),
      'active',
      src.styleId,
      src.aspectRatio,
      now,
      now,
    );
    const charMap = new Map<string, string>();
    for (const c of all<Record<string, string>>('SELECT * FROM characters WHERE project_id = ?', id)) {
      const nid = newId('chr_');
      charMap.set(c.id!, nid);
      run(
        `INSERT INTO characters (id, project_id, name, role, description, personality, appearance, wardrobe, notes, visual_prompt, reference_asset_ids, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`,
        nid, newPid, c.name!, c.role!, c.description!, c.personality!, c.appearance!, c.wardrobe!, c.notes!, c.visual_prompt!, now, now,
      );
    }
    for (const w of all<Record<string, string | number>>('SELECT * FROM world_entries WHERE project_id = ?', id)) {
      run(
        'INSERT INTO world_entries (id, project_id, kind, title, content, canonical, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        newId('wld_'), newPid, w.kind as string, w.title as string, w.content as string, w.canonical as number, now, now,
      );
    }
    for (const s of all<Record<string, string>>('SELECT * FROM stories WHERE project_id = ?', id)) {
      const sid = newId('sty_');
      run(
        `INSERT INTO stories (id, project_id, title, logline, synopsis, genre, tone, audience, themes, structure, script, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        sid, newPid, s.title!, s.logline!, s.synopsis!, s.genre!, s.tone!, s.audience!, s.themes!, s.structure!, s.script!, s.status!, now, now,
      );
      for (const sc of all<Record<string, string | number | null>>('SELECT * FROM scenes WHERE story_id = ?', s.id!)) {
        const chars = parseJson<string[]>(sc.character_ids as string, []).map((c) => charMap.get(c)).filter(Boolean);
        run(
          `INSERT INTO scenes (id, story_id, position, title, summary, content, visual_description, narration, character_ids,
             image_prompt, negative_prompt, seed, camera_fx, style_id, duration_ms, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          newId('scn_'), sid, sc.position as number, sc.title as string, sc.summary as string, sc.content as string,
          sc.visual_description as string, sc.narration as string, JSON.stringify(chars), sc.image_prompt as string,
          sc.negative_prompt as string, sc.seed as number | null, sc.camera_fx as string, sc.style_id as string | null,
          sc.duration_ms as number | null, now, now,
        );
      }
    }
  });
  log({
    category: 'project',
    action: 'project.duplicate',
    source: 'user',
    status: 'ok',
    projectId: newPid,
    message: `Projeto duplicado a partir de "${src.name}".`,
    details: { sourceProjectId: id },
  });
  return getProject(newPid);
}
