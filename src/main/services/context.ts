import type { ContextRef } from '@shared/types';
import { getProject } from './projects';
import { getCharacter, getStory, getWorldEntry, listCharacters, listScenes, listWorld } from './narrative';

/**
 * Monta o bloco de contexto narrativo (fichas de personagens, regras do mundo,
 * roteiro) enviado ao modelo. Somente itens selecionados pelo usuário são enviados.
 */
export function buildContextBlock(refs: ContextRef[], maxChars = 120_000): string {
  const parts: string[] = [];
  for (const ref of refs) {
    try {
      if (ref.type === 'project') {
        const p = getProject(ref.id);
        parts.push(`## Projeto: ${p.name}\n${p.description}`);
        const chars = listCharacters(p.id);
        if (chars.length) parts.push('## Personagens do projeto\n' + chars.map(characterSheet).join('\n\n'));
        const world = listWorld(p.id).filter((w) => w.canonical);
        if (world.length) parts.push('## Universo (fatos canônicos)\n' + world.map((w) => `- [${w.kind}] ${w.title}: ${w.content}`).join('\n'));
      } else if (ref.type === 'story') {
        const s = getStory(ref.id);
        const scenes = listScenes(s.id);
        parts.push(
          [
            `## História: ${s.title}`,
            s.logline && `Logline: ${s.logline}`,
            s.genre && `Gênero: ${s.genre}`,
            s.tone && `Tom: ${s.tone}`,
            s.audience && `Público: ${s.audience}`,
            s.synopsis && `Sinopse:\n${s.synopsis}`,
            s.structure && `Estrutura:\n${s.structure}`,
            s.script && `Roteiro atual:\n${s.script}`,
            scenes.length && 'Cenas:\n' + scenes.map((c, i) => `${i + 1}. ${c.title} — ${c.summary}${c.narration ? `\n   Narração: ${c.narration}` : ''}`).join('\n'),
          ]
            .filter(Boolean)
            .join('\n'),
        );
      } else if (ref.type === 'character') {
        parts.push('## Personagem\n' + characterSheet(getCharacter(ref.id)));
      } else if (ref.type === 'world') {
        const w = getWorldEntry(ref.id);
        parts.push(`## Universo: [${w.kind}] ${w.title}\n${w.content}`);
      }
    } catch {
      /* item removido: ignora */
    }
  }
  const text = parts.join('\n\n');
  return text.length > maxChars ? `${text.slice(0, maxChars)}\n[contexto truncado]` : text;
}

function characterSheet(c: ReturnType<typeof getCharacter>): string {
  return [
    `### ${c.name}${c.role ? ` (${c.role})` : ''}`,
    c.description && `Descrição: ${c.description}`,
    c.personality && `Personalidade: ${c.personality}`,
    c.appearance && `Aparência: ${c.appearance}`,
    c.wardrobe && `Vestuário: ${c.wardrobe}`,
    c.notes && `Notas: ${c.notes}`,
  ]
    .filter(Boolean)
    .join('\n');
}
