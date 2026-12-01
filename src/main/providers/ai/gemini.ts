import { GoogleGenAI } from '@google/genai';
import type { ModelInfo } from '@shared/types';
import type { ChatProvider, ChatRequest, ChatResult } from './types';

export function createGeminiProvider(apiKey: string): ChatProvider {
  const ai = new GoogleGenAI({ apiKey });

  return {
    id: 'gemini',

    async listModels() {
      const out: ModelInfo[] = [];
      const pager = await ai.models.list({ config: { pageSize: 100 } });
      for await (const m of pager) {
        const actions = m.supportedActions ?? [];
        if (!m.name) continue;
        out.push({
          id: m.name.replace(/^models\//, ''),
          label: m.displayName || m.name,
          capabilities: actions,
        });
      }
      return out;
    },

    async testConnection() {
      const pager = await ai.models.list({ config: { pageSize: 1 } });
      return `Conexão OK. ${pager.page.length ? 'Modelos disponíveis para a chave.' : 'Nenhum modelo retornado.'}`;
    },

    async chat(req: ChatRequest): Promise<ChatResult> {
      const stream = await ai.models.generateContentStream({
        model: req.model,
        contents: req.messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [
          ...(m.images ?? []).map((img) => ({ inlineData: { mimeType: img.mime, data: img.base64 } })),
          { text: m.content },
        ] })),
        config: {
          ...(req.system ? { systemInstruction: req.system } : {}),
          ...(req.maxTokens ? { maxOutputTokens: req.maxTokens } : {}),
          ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
          abortSignal: req.signal,
        },
      });
      let text = '';
      let usage: ChatResult['usage'] = {};
      let stopReason: string | null = null;
      let model = req.model;
      for await (const chunk of stream) {
        const t = chunk.text;
        if (t) {
          text += t;
          req.onDelta?.(t);
        }
        if (chunk.modelVersion) model = chunk.modelVersion;
        const fr = chunk.candidates?.[0]?.finishReason;
        if (fr) stopReason = String(fr);
        if (chunk.usageMetadata) {
          usage = {
            inputTokens: chunk.usageMetadata.promptTokenCount,
            outputTokens: chunk.usageMetadata.candidatesTokenCount,
          };
        }
      }
      return { text, usage, stopReason, model };
    },
  };
}
