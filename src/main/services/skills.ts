import type { Skill, SkillCategory, SkillDraft, StylePreset } from '@shared/types';
import { findById, findMany, insertObj, updateObj, type TableSpec } from '../db/mapper';
import { get, run, tx } from '../db/database';
import { newId, nowIso } from '../core/ids';
import { AppError, notFound } from '../core/errors';
import { log } from '../core/logger';
import { mergeSkill, skillKey } from './skill-logic';
import { DEFAULT_TEXT_STYLE } from './settings';
import { saveStyle } from './styles';
import { updateProject } from './projects';
import { isCameraFx } from './reference-analysis';

/**
 * Biblioteca de skills: técnicas reutilizáveis de áudio, animação e design
 * gráfico. Cada análise de vídeo de referência soma skills aqui (sem duplicar:
 * a mesma técnica, pela chave do nome, é reforçada). É global — vale para
 * todos os projetos e vídeos futuros.
 */
export const SKILL_SPEC: TableSpec = { table: 'skills', json: ['tags', 'examples'], bool: ['favorite'] };

export function listSkills(filter: { category?: SkillCategory; search?: string } = {}): Skill[] {
  const where: string[] = [];
  const params: string[] = [];
  if (filter.category) {
    where.push('category = ?');
    params.push(filter.category);
  }
  if (filter.search) {
    where.push('(name LIKE ? OR description LIKE ? OR tags LIKE ?)');
    params.push(`%${filter.search}%`, `%${filter.search}%`, `%${filter.search}%`);
  }
  return findMany<Skill>(SKILL_SPEC, `${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY favorite DESC, uses DESC, name COLLATE NOCASE`, ...params);
}

export function getSkill(id: string): Skill {
  const s = findById<Skill>(SKILL_SPEC, id);
  if (!s) throw notFound('Skill');
  return s;
}

function findByKey(category: SkillCategory, key: string): Skill | undefined {
  const r = get<{ id: string }>('SELECT id FROM skills WHERE category = ? AND key = ?', category, key);
  return r ? getSkill(r.id) : undefined;
}

/** Cria ou edita uma skill manualmente. */
export function saveSkill(input: SkillDraft & { id?: string; favorite?: boolean }): Skill {
  const key = skillKey(input.name);
  if (!key) throw new AppError('VALIDATION', 'Dê um nome à skill.');
  const clash = findByKey(input.category, key);
  if (clash && clash.id !== input.id) throw new AppError('CONFLICT', `Já existe a skill "${clash.name}" nesta categoria.`, { hint: 'Edite a existente ou escolha outro nome.' });
  const now = nowIso();
  const fields = { category: input.category, key, name: input.name, description: input.description, instructions: input.instructions, promptHint: input.promptHint, tags: input.tags };
  if (input.id) {
    getSkill(input.id);
    updateObj(SKILL_SPEC, input.id, { ...fields, ...(input.favorite !== undefined ? { favorite: input.favorite } : {}), updatedAt: now });
    return getSkill(input.id);
  }
  const s: Skill = { id: newId('skl_'), ...fields, examples: [], uses: 1, favorite: input.favorite ?? false, origin: 'user', createdAt: now, updatedAt: now };
  insertObj(SKILL_SPEC, s as unknown as Record<string, unknown>);
  log({ category: 'settings', action: 'skill.create', source: 'user', status: 'ok', message: `Skill criada: ${s.name}` });
  return s;
}

export function setSkillFavorite(id: string, favorite: boolean): Skill {
  getSkill(id);
  updateObj(SKILL_SPEC, id, { favorite, updatedAt: nowIso() });
  return getSkill(id);
}

export function deleteSkill(id: string): void {
  const s = getSkill(id);
  run('DELETE FROM skills WHERE id = ?', id);
  log({ level: 'warn', category: 'settings', action: 'skill.delete', source: 'user', status: 'ok', message: `Skill excluída: ${s.name}` });
}

/** Soma as skills de uma análise à biblioteca. Devolve os ids (novos e reforçados). */
export function absorbSkills(drafts: SkillDraft[], source: { referenceId: string; title: string }): { ids: string[]; added: number; reinforced: number } {
  const ids: string[] = [];
  let added = 0;
  let reinforced = 0;
  const at = nowIso();
  tx(() => {
    for (const d of drafts) {
      const key = skillKey(d.name);
      if (!key) continue;
      const example = { referenceId: source.referenceId, title: source.title.slice(0, 200), note: d.description.slice(0, 300), at };
      const cur = findByKey(d.category, key);
      if (cur) {
        const merged = mergeSkill(cur, d, example);
        if (merged.uses > cur.uses) reinforced++;
        updateObj(SKILL_SPEC, cur.id, { ...merged, updatedAt: at });
        ids.push(cur.id);
      } else {
        const s: Skill = { id: newId('skl_'), key, ...d, examples: [example], uses: 1, favorite: false, origin: 'ai', createdAt: at, updatedAt: at };
        insertObj(SKILL_SPEC, s as unknown as Record<string, unknown>);
        ids.push(s.id);
        added++;
      }
    }
  });
  if (drafts.length) {
    log({ category: 'ai', action: 'skills.absorb', status: 'ok', message: `Biblioteca de skills: ${added} nova(s), ${reinforced} reforçada(s) a partir de "${source.title}".` });
  }
  return { ids, added, reinforced };
}

export function getSkills(ids: string[]): Skill[] {
  return ids.map((id) => findById<Skill>(SKILL_SPEC, id)).filter((s): s is Skill => Boolean(s));
}

/**
 * Cria um estilo visual a partir de skills de animação/design: os trechos de
 * prompt viram o sufixo do estilo e o movimento de câmera vem das tags.
 */
export function styleFromSkills(input: { ids: string[]; name: string; projectId?: string | null }): StylePreset {
  const skills = getSkills(input.ids).filter((s) => s.category !== 'audio');
  if (!skills.length) throw new AppError('VALIDATION', 'Escolha ao menos uma skill de animação ou de design gráfico.');
  const fx = skills.flatMap((s) => s.tags).find((t) => isCameraFx(t));
  const style = saveStyle({
    name: input.name.slice(0, 120),
    category: 'custom',
    description: skills.map((s) => s.name).join(' · ').slice(0, 2000),
    data: {
      promptSuffix: skills.map((s) => s.promptHint).filter(Boolean).join(', ').slice(0, 1500),
      negativePrompt: 'text, watermark, logo, signature, blurry, low quality, deformed hands, extra fingers',
      palette: skills.filter((s) => s.category === 'design').map((s) => s.name).join(', ').slice(0, 500),
      finish: { grain: 0, vignette: 0, saturation: 1, contrast: 1, warmth: 0 },
      defaultCameraFx: fx && isCameraFx(fx) ? fx : 'zoom_in',
      captionStyle: skills.some((s) => /palavra|word/i.test(`${s.name} ${s.instructions}`)) ? 'word_by_word' : 'sentence',
      textStyle: { ...DEFAULT_TEXT_STYLE },
    },
  });
  if (input.projectId) updateProject(input.projectId, { styleId: style.id });
  return style;
}

export const SKILLS_EXPORT_FORMAT = 'historiei.skills.v1';

export function exportSkills(ids: string[]): string {
  const list = (ids.length ? getSkills(ids) : listSkills()).map(({ category, name, description, instructions, promptHint, tags, uses }) => ({ category, name, description, instructions, promptHint, tags, uses }));
  return JSON.stringify({ format: SKILLS_EXPORT_FORMAT, exportedAt: nowIso(), skills: list }, null, 2);
}

/** Importa skills de outro computador/biblioteca, somando às existentes. */
export function importSkills(json: string, normalize: (raw: unknown) => SkillDraft[]): { imported: number } {
  let data: { format?: string; skills?: unknown };
  try {
    data = JSON.parse(json);
  } catch {
    throw new AppError('VALIDATION', 'Arquivo inválido.');
  }
  if (data.format !== SKILLS_EXPORT_FORMAT) throw new AppError('VALIDATION', 'Este arquivo não é uma exportação de skills do HISTORIEI.');
  const drafts = normalize(data.skills).slice(0, 500);
  let imported = 0;
  tx(() => {
    for (const d of drafts) {
      const key = skillKey(d.name);
      const cur = findByKey(d.category, key);
      if (cur) {
        updateObj(SKILL_SPEC, cur.id, { ...mergeSkill(cur, d, { referenceId: 'import', title: 'Importação', note: '', at: nowIso() }), updatedAt: nowIso() });
      } else {
        const now = nowIso();
        insertObj(SKILL_SPEC, { id: newId('skl_'), key, ...d, examples: [], uses: 1, favorite: false, origin: 'user', createdAt: now, updatedAt: now } as unknown as Record<string, unknown>);
      }
      imported++;
    }
  });
  return { imported };
}
