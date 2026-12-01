import { all, likeContains, searchNorm } from '../db/database';

export interface SearchHit {
  type: 'project' | 'story' | 'scene' | 'character' | 'world' | 'asset' | 'conversation';
  id: string;
  /** Para cenas: a história que a contém. */
  parentId?: string | null;
  projectId: string | null;
  title: string;
  snippet: string;
}

function snippet(text: string, q: string): string {
  // NFD + remoção de acentos preserva o comprimento em caracteres base apenas aproximadamente;
  // por isso a posição é procurada no texto normalizado caractere a caractere.
  const i = indexOfNorm(text, q);
  if (i < 0) return text.slice(0, 120);
  const s = Math.max(0, i - 50);
  return `${s > 0 ? '…' : ''}${text.slice(s, i + q.length + 70)}${i + q.length + 70 < text.length ? '…' : ''}`;
}

function indexOfNorm(text: string, q: string): number {
  const nq = searchNorm(q);
  if (!nq) return -1;
  const chars = Array.from(text);
  const normChars = chars.map((c) => searchNorm(c));
  const joined = normChars.join('');
  const at = joined.indexOf(nq);
  if (at < 0) return -1;
  // converte a posição no texto normalizado para a posição no original
  let acc = 0;
  for (let k = 0; k < chars.length; k++) {
    if (acc >= at) return chars.slice(0, k).join('').length;
    acc += normChars[k]!.length;
  }
  return -1;
}

/** Busca global simples (LIKE) em projetos, histórias, cenas, personagens, universo, mídias e conversas. */
export function globalSearch(q: string): SearchHit[] {
  const like = likeContains(q);
  const hits: SearchHit[] = [];
  const add = (type: SearchHit['type'], rows: Array<{ id: string; project_id: string | null; title: string; body: string; parent_id?: string | null }>) => {
    for (const r of rows) hits.push({ type, id: r.id, projectId: r.project_id, parentId: r.parent_id ?? null, title: r.title, snippet: snippet(r.body || r.title, q) });
  };
  add('project', all("SELECT id, id AS project_id, name AS title, description AS body FROM projects WHERE norm(name) LIKE ? ESCAPE '\\' OR norm(description) LIKE ? ESCAPE '\\' LIMIT 20", like, like));
  add('story', all("SELECT id, project_id, title, (logline || ' ' || synopsis || ' ' || script) AS body FROM stories WHERE norm(title) LIKE ? ESCAPE '\\' OR norm(logline) LIKE ? ESCAPE '\\' OR norm(synopsis) LIKE ? ESCAPE '\\' OR norm(script) LIKE ? ESCAPE '\\' LIMIT 30", like, like, like, like));
  add('scene', all("SELECT s.id, st.project_id, s.story_id AS parent_id, s.title, (s.summary || ' ' || s.content || ' ' || s.narration) AS body FROM scenes s JOIN stories st ON st.id = s.story_id WHERE norm(s.title) LIKE ? ESCAPE '\\' OR norm(s.content) LIKE ? ESCAPE '\\' OR norm(s.narration) LIKE ? ESCAPE '\\' LIMIT 30", like, like, like));
  add('character', all("SELECT id, project_id, name AS title, (description || ' ' || personality || ' ' || appearance) AS body FROM characters WHERE norm(name) LIKE ? ESCAPE '\\' OR norm(description) LIKE ? ESCAPE '\\' LIMIT 20", like, like));
  add('world', all("SELECT id, project_id, title, content AS body FROM world_entries WHERE norm(title) LIKE ? ESCAPE '\\' OR norm(content) LIKE ? ESCAPE '\\' LIMIT 20", like, like));
  add('asset', all("SELECT id, project_id, title, tags AS body FROM assets WHERE norm(title) LIKE ? ESCAPE '\\' OR norm(tags) LIKE ? ESCAPE '\\' LIMIT 20", like, like));
  add('conversation', all("SELECT c.id, c.project_id, c.title, '' AS body FROM conversations c WHERE norm(c.title) LIKE ? ESCAPE '\\' LIMIT 20", like));
  const archived = new Set(all<{ id: string }>("SELECT id FROM projects WHERE status = 'archived'").map((r) => r.id));
  return hits.filter((h) => !h.projectId || !archived.has(h.projectId));
}
