import type { ContextRef } from '@shared/types';
import { newCorrelationId } from '../core/ids';
import { traced, promptForLog } from '../core/logger';
import { getChatProvider } from '../providers/ai/registry';
import { buildContextBlock } from './context';
import { recordUsage } from './usage';

export type AssistTask =
  | 'logline'
  | 'synopsis'
  | 'structure'
  | 'script'
  | 'scenes'
  | 'dialogue'
  | 'narration'
  | 'rewrite'
  | 'variations'
  | 'continuity'
  | 'character'
  | 'visual_prompt'
  | 'shorten'
  | 'hook_loop'
  | 'caption_post'
  | 'free';

/**
 * Instruções por tarefa. A estrutura "documentário viral" vem do que já
 * funcionou no canal do usuário (gancho → contexto → atos → virada → dado → pergunta em loop).
 */
export const TASK_INSTRUCTIONS: Record<AssistTask, string> = {
  logline: 'Escreva 3 opções de logline (uma frase cada) para a história. Numere as opções.',
  synopsis: 'Escreva uma sinopse clara e envolvente (3 a 5 parágrafos) a partir do material.',
  structure:
    'Proponha a estrutura narrativa em atos/beats, com objetivo dramático de cada parte. Para vídeos curtos verticais use: 1) Gancho (0–3 s) com frase chocante que depois fecha o loop; 2) Contexto (quem, quando, onde, com data real); 3) Atos numerados com data e local; 4) Virada ou conclusão; 5) Dado forte; 6) Pergunta final que retorna à frase do gancho.',
  script:
    'Escreva o roteiro completo pronto para narração, com frases curtas separadas por linhas (pausas naturais). Números em dígitos. Indique entre colchetes sugestões de imagem e efeito sonoro por trecho.',
  scenes:
    'Divida o roteiro em cenas para produção. Responda SOMENTE com um array JSON válido, sem texto antes ou depois, no formato: [{"title": "...", "summary": "...", "narration": "trecho exato da narração", "visualDescription": "o que aparece na tela", "imagePrompt": "prompt em inglês: cena primeiro, elementos separados, personagem curto no fim", "cameraFx": "zoom_in|zoom_out|pan_left|pan_right|pan_up|pan_down|shake|none"}].',
  dialogue: 'Escreva os diálogos da cena com vozes distintas para cada personagem, coerentes com suas fichas.',
  narration: 'Escreva a narração em voz off para o trecho, com ritmo para leitura em voz alta e frases curtas.',
  rewrite: 'Reescreva o texto seguindo as instruções, mantendo os fatos e o sentido.',
  variations: 'Crie 3 variações diferentes do texto (tom, ritmo ou abordagem). Numere as variações.',
  continuity:
    'Analise o texto em busca de contradições com os fatos canônicos, a cronologia e as fichas de personagens do contexto. Liste cada possível contradição com citação do trecho e do fato conflitante. Se não houver, diga explicitamente que não encontrou contradições. Não invente fatos.',
  character:
    'Desenvolva a ficha do personagem: papel, personalidade, motivação, aparência física, vestuário e uma descrição visual fixa e curta em inglês para manter consistência entre imagens.',
  visual_prompt:
    'Crie um prompt de imagem em inglês: descreva a CENA primeiro (ação, ambiente, composição, luz), depois elementos separados, e por último o personagem em uma descrição curta. Evite pedir texto legível, relógios e elementos que modelos costumam errar. Dê também um prompt negativo curto.',
  shorten:
    'Encurte o texto em cerca de 20% mantendo o gancho, os fatos essenciais, a virada e a frase final em loop. Devolva apenas o texto encurtado.',
  hook_loop:
    'Proponha 5 frases de gancho para os primeiros 3 segundos e, para cada uma, a frase final que fecha o loop reconectando com o início.',
  caption_post:
    'Escreva a legenda da publicação: frase do gancho com um emoji, 3 linhas com os fatos principais, uma pergunta para engajar e de 5 a 8 hashtags relevantes. Sugira também um comentário fixado que puxe o próximo episódio.',
  free: 'Atenda às instruções do usuário.',
};

export async function runAssist(input: {
  providerId: string;
  model: string;
  task: AssistTask;
  projectId: string | null;
  input: string;
  instructions: string;
  contextRefs: ContextRef[];
}): Promise<{ text: string; model: string; usage: { inputTokens?: number; outputTokens?: number } }> {
  const correlationId = newCorrelationId();
  const context = buildContextBlock(input.contextRefs);
  const system = [
    'Você é um roteirista e diretor criativo do HISTORIEI. Responda em português do Brasil (exceto prompts de imagem, que devem ser em inglês).',
    'Use apenas fatos presentes no material ou no contexto; quando precisar supor algo, sinalize como sugestão.',
    context && `# Contexto do projeto\n${context}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const user = [`# Tarefa\n${TASK_INSTRUCTIONS[input.task]}`, input.instructions && `# Instruções adicionais\n${input.instructions}`, input.input && `# Material\n${input.input}`]
    .filter(Boolean)
    .join('\n\n');
  return traced(
    {
      category: 'ai',
      action: `assist.${input.task}`,
      source: 'user',
      projectId: input.projectId,
      correlationId,
      message: `Assistente de escrita (${input.task}) com ${input.providerId}/${input.model}`,
      details: { providerId: input.providerId, model: input.model, prompt: promptForLog(input.input) },
    },
    async () => {
      const provider = getChatProvider(input.providerId);
      const r = await provider.chat({ model: input.model, system, messages: [{ role: 'user', content: user }], maxTokens: 16_000 });
      recordUsage({ providerId: input.providerId, model: r.model, operation: `assist.${input.task}`, usage: r.usage, projectId: input.projectId, correlationId });
      return { text: r.text, model: r.model, usage: r.usage };
    },
    (r) => ({ usage: r.usage, outputChars: r.text.length }),
  );
}

export { extractJsonArray } from '@shared/text';
