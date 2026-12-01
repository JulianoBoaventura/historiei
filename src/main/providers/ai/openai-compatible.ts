import OpenAI from 'openai';
import type { ModelInfo } from '@shared/types';
import type { ChatProvider, ChatRequest, ChatResult } from './types';

/**
 * Adaptador para a API Chat Completions — usado pela OpenAI e pelo OpenRouter
 * (que documenta compatibilidade com o SDK oficial da OpenAI via baseURL).
 */
export function createOpenAICompatibleProvider(opts: {
  id: 'openai' | 'openrouter';
  apiKey: string;
  baseURL?: string;
  defaultHeaders?: Record<string, string>;
  /** Filtro para a lista de modelos (ex.: apenas modelos de chat da OpenAI). */
  modelFilter?: (id: string) => boolean;
}): ChatProvider {
  const client = new OpenAI({
    apiKey: opts.apiKey,
    baseURL: opts.baseURL,
    defaultHeaders: opts.defaultHeaders,
    maxRetries: 2,
    timeout: 10 * 60_000,
  });

  return {
    id: opts.id,

    async listModels(signal) {
      const out: ModelInfo[] = [];
      for await (const m of client.models.list({ signal })) {
        if (!opts.modelFilter || opts.modelFilter(m.id)) {
          const name = (m as unknown as { name?: string }).name;
          out.push({ id: m.id, label: name || m.id });
        }
      }
      return out.sort((a, b) => a.id.localeCompare(b.id));
    },

    async testConnection() {
      const page = await client.models.list();
      return `Conexão OK. ${page.data.length} modelo(s) visível(is) para a conta.`;
    },

    async chat(req: ChatRequest): Promise<ChatResult> {
      const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [];
      if (req.system) messages.push({ role: 'system', content: req.system });
      for (const m of req.messages) {
        if (m.role === 'user' && m.images?.length) {
          messages.push({
            role: 'user',
            content: [
              ...m.images.map((img) => ({ type: 'image_url' as const, image_url: { url: `data:${img.mime};base64,${img.base64}`, detail: 'low' as const } })),
              { type: 'text' as const, text: m.content },
            ],
          });
        } else messages.push({ role: m.role, content: m.content });
      }
      const stream = await client.chat.completions.create(
        {
          model: req.model,
          messages,
          stream: true,
          stream_options: { include_usage: true },
          ...(req.maxTokens ? { max_completion_tokens: req.maxTokens } : {}),
          ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
        },
        { signal: req.signal },
      );
      let text = '';
      let usage: ChatResult['usage'] = {};
      let stopReason: string | null = null;
      let model = req.model;
      for await (const chunk of stream) {
        model = chunk.model || model;
        const choice = chunk.choices[0];
        const delta = choice?.delta?.content;
        if (delta) {
          text += delta;
          req.onDelta?.(delta);
        }
        if (choice?.finish_reason) stopReason = choice.finish_reason;
        if (chunk.usage) usage = { inputTokens: chunk.usage.prompt_tokens, outputTokens: chunk.usage.completion_tokens };
      }
      return { text, usage, stopReason, model };
    },
  };
}

/** Heurística conservadora: esconde modelos claramente não-chat da listagem da OpenAI. */
export function isLikelyOpenAIChatModel(id: string): boolean {
  return !/(embedding|whisper|tts|transcribe|dall-e|image|moderation|davinci|babbage|realtime|audio|search|computer-use|sora)/i.test(id);
}
