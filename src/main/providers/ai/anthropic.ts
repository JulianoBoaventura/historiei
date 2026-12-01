import Anthropic from '@anthropic-ai/sdk';
import type { ModelInfo } from '@shared/types';
import { AppError } from '../../core/errors';
import type { ChatProvider, ChatRequest, ChatResult } from './types';

/**
 * Modelos que aceitam o fallback server-side ("fallbacks: 'default'") quando um
 * classificador de segurança recusa a resposta. Para os demais, a recusa é
 * exibida ao usuário com a categoria informada pela API.
 */
const SERVER_FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-opus-5', 'claude-fable-5-2', 'claude-fable-5-1', 'claude-sonnet-5-5']);

export function createAnthropicProvider(apiKey: string): ChatProvider {
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 10 * 60_000 });

  return {
    id: 'anthropic',

    async listModels(signal) {
      const out: ModelInfo[] = [];
      for await (const m of client.models.list({ limit: 100 }, { signal })) {
        out.push({ id: m.id, label: m.display_name || m.id });
      }
      return out;
    },

    async testConnection() {
      const page = await client.models.list({ limit: 1 });
      return `Conexão OK. ${page.data.length ? 'Modelos disponíveis para a conta.' : 'Nenhum modelo retornado.'}`;
    },

    async chat(req: ChatRequest): Promise<ChatResult> {
      const useFallback = SERVER_FALLBACK_MODELS.has(req.model);
      const params = {
        model: req.model,
        max_tokens: req.maxTokens ?? 32_000,
        system: req.system || undefined,
        messages: req.messages.map((m) => ({
          role: m.role,
          content: m.images?.length
            ? [
                ...m.images.map((img) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: img.mime, data: img.base64 } })),
                { type: 'text' as const, text: m.content },
              ]
            : m.content,
        })),
        ...(req.effort ? { output_config: { effort: req.effort } } : {}),
        ...(useFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      };
      const stream = client.beta.messages.stream(params, { signal: req.signal });
      stream.on('text', (delta) => req.onDelta?.(delta));
      const final = await stream.finalMessage();
      if (final.stop_reason === 'refusal') {
        const cat = (final as { stop_details?: { category?: string | null } }).stop_details?.category;
        throw new AppError('PROVIDER_ERROR', 'O modelo recusou esta solicitação.', {
          hint: `Categoria informada pelo provedor: ${cat ?? 'não informada'}. Reformule o pedido.`,
        });
      }
      const text = final.content
        .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text')
        .map((b) => b.text)
        .join('');
      return {
        text,
        model: final.model,
        stopReason: final.stop_reason,
        usage: { inputTokens: final.usage.input_tokens, outputTokens: final.usage.output_tokens },
      };
    },
  };
}
