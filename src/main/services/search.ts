import { all } from '../db/database';

export interface SearchHit {
  type: 'project' | 'story' | 'scene' | 'character' | 'world' | 'asset' | 'conversation';
  id: string;
  projectId: string | null;
  title: string;
  snippet: string;
}

function snippet(text: string, q: string): string {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text.slice(0, 120);
  const s = Math.max(0, i - 50);
  return `${s > 0 ? '…' : ''}${text.slice(s, i + q.length + 70)}${i + q.length + 70 < text.length ? '…' : ''}`;
}

/** Busca global simples (LIKE) em projetos, histórias, cenas, personagens, universo, mídias e conversas. */
export function globalSearch(q: string): SearchHit[] {
  const like = `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
  const hits: SearchHit[] = [];
  const add = (type: SearchHit['type'], rows: Array<{ id: string; project_id: string | null; title: string; body: string }>) => {
    for (const r of rows) hits.push({ type, id: r.id, projectId: r.project_id, title: r.title, snippet: snippet(r.body || r.title, q) });
  };
  add('project', all("SELECT id, id AS project_id, name AS title, description AS body FROM projects WHERE name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' LIMIT 20", like, like));
  add('story', all("SELECT id, project_id, title, (logline || ' ' || synopsis || ' ' || script) AS body FROM stories WHERE title LIKE ? ESCAPE '\\' OR logline LIKE ? ESCAPE '\\' OR synopsis LIKE ? ESCAPE '\\' OR script LIKE ? ESCAPE '\\' LIMIT 30", like, like, like, like));
  add('scene', all("SELECT s.id, st.project_id, s.title, (s.summary || ' ' || s.content || ' ' || s.narration) AS body FROM scenes s JOIN stories st ON st.id = s.story_id WHERE s.title LIKE ? ESCAPE '\\' OR s.content LIKE ? ESCAPE '\\' OR s.narration LIKE ? ESCAPE '\\' LIMIT 30", like, like, like));
  add('character', all("SELECT id, project_id, name AS title, (description || ' ' || personality || ' ' || appearance) AS body FROM characters WHERE name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' LIMIT 20", like, like));
  add('world', all("SELECT id, project_id, title, content AS body FROM world_entries WHERE title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\' LIMIT 20", like, like));
  add('asset', all("SELECT id, project_id, title, tags AS body FROM assets WHERE title LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\' LIMIT 20", like, like));
  add('conversation', all("SELECT c.id, c.project_id, c.title, '' AS body FROM conversations c WHERE c.title LIKE ? ESCAPE '\\' LIMIT 20", like));
  return hits;
}
