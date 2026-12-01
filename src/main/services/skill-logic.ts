/**
 * Regras puras da biblioteca de skills: identidade (chave), normalização da
 * resposta da IA, soma/mescla sem duplicar e montagem do bloco de instruções.
 */
import type { Skill, SkillCategory, SkillDraft } from '@shared/types';
import { SKILL_CATEGORIES } from '@shared/types';

export const SKILL_CATEGORY_LABEL: Record<SkillCategory, string> = { audio: 'Áudio', animacao: 'Animação', design: 'Design gráfico' };

/** Chave estável: minúsculas, sem acentos e sem pontuação ("Gancho com Pergunta!" → "gancho-com-pergunta"). */
export function skillKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function skillCategoryOf(v: unknown): SkillCategory | null {
  const s = typeof v === 'string' ? skillKey(v) : '';
  if ((SKILL_CATEGORIES as readonly string[]).includes(s)) return s as SkillCategory;
  if (/^(audio|som|sound|voz|voice|musica|music)/.test(s)) return 'audio';
  if (/^(anim|motion|movimento|edicao|edit|ritmo|corte)/.test(s)) return 'animacao';
  if (/^(design|grafic|graphic|visual|tipograf|cor|color|layout)/.test(s)) return 'design';
  return null;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Normaliza as skills sugeridas pela IA: categoria válida, nome obrigatório, sem repetição. */
export function normalizeSkillDrafts(raw: unknown, max = 24): SkillDraft[] {
  const out: SkillDraft[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const category = skillCategoryOf(o.category);
    const name = str(o.name, 120);
    if (!category || !name || !skillKey(name)) continue;
    const id = `${category}:${skillKey(name)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      category,
      name,
      description: str(o.description, 2000),
      instructions: str(o.instructions, 4000),
      promptHint: str(o.promptHint, 1000),
      tags: (Array.isArray(o.tags) ? o.tags : []).map((t) => str(t, 40).toLowerCase()).filter(Boolean).slice(0, 12),
    });
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Soma uma observação nova a uma skill existente. O texto já existente é
 * preservado (pode ter sido editado pelo usuário); só campos vazios são
 * preenchidos. A mesma referência não conta duas vezes.
 */
export function mergeSkill(
  existing: Pick<Skill, 'description' | 'instructions' | 'promptHint' | 'tags' | 'examples' | 'uses'>,
  incoming: SkillDraft,
  example: { referenceId: string; title: string; note: string; at: string },
): Pick<Skill, 'description' | 'instructions' | 'promptHint' | 'tags' | 'examples' | 'uses'> {
  const already = existing.examples.some((e) => e.referenceId === example.referenceId);
  return {
    description: existing.description || incoming.description,
    instructions: existing.instructions || incoming.instructions,
    promptHint: existing.promptHint || incoming.promptHint,
    tags: [...new Set([...existing.tags, ...incoming.tags])].slice(0, 20),
    examples: already ? existing.examples : [...existing.examples, example].slice(-10),
    uses: already ? existing.uses : existing.uses + 1,
  };
}

/** Bloco de instruções enviado à IA, agrupado por categoria. */
export function skillsPromptBlock(skills: Array<Pick<Skill, 'category' | 'name' | 'description' | 'instructions' | 'promptHint'>>): string {
  if (!skills.length) return '';
  return SKILL_CATEGORIES.map((c) => {
    const list = skills.filter((s) => s.category === c);
    if (!list.length) return '';
    return `## ${SKILL_CATEGORY_LABEL[c]}\n${list
      .map((s) => `- ${s.name}: ${s.instructions || s.description}${s.promptHint ? ` (prompt de imagem: ${s.promptHint})` : ''}`)
      .join('\n')}`;
  })
    .filter(Boolean)
    .join('\n\n');
}
