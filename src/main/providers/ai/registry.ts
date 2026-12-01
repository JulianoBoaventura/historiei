import type { ModelInfo } from '@shared/types';
import { AppError } from '../../core/errors';
import { requireCredential } from '../../services/credentials';
import { createAnthropicProvider } from './anthropic';
import { createGeminiProvider } from './gemini';
import { createOpenAICompatibleProvider, isLikelyOpenAIChatModel } from './openai-compatible';
import type { ChatProvider } from './types';

type Factory = () => ChatProvider;

/**
 * Registro de provedores de chat. Para adicionar um provedor novo basta
 * registrar uma fábrica aqui (e a definição em shared/providers.ts).
 */
const factories: Record<string, Factory> = {
  anthropic: () => createAnthropicProvider(requireCredential('anthropic')),
  openai: () =>
    createOpenAICompatibleProvider({
      id: 'openai',
      apiKey: requireCredential('openai'),
      modelFilter: isLikelyOpenAIChatModel,
    }),
  openrouter: () =>
    createOpenAICompatibleProvider({
      id: 'openrouter',
      apiKey: requireCredential('openrouter'),
      baseURL: 'https://openrouter.ai/api/v1',
      defaultHeaders: { 'X-Title': 'HISTORIEI' },
    }),
  gemini: () => createGeminiProvider(requireCredential('gemini')),
};

let overrides: Record<string, Factory> = {};

export function registerChatProviderForTesting(id: string, f: Factory | null): void {
  if (f) overrides[id] = f;
  else delete overrides[id];
}

export function resetChatProvidersForTesting(): void {
  overrides = {};
}

export function chatProviderIds(): string[] {
  return Object.keys(factories);
}

export function getChatProvider(id: string): ChatProvider {
  const f = overrides[id] ?? factories[id];
  if (!f) throw new AppError('UNSUPPORTED', `Provedor de chat não suportado: ${id}`);
  return f();
}

export type { ChatProvider, ModelInfo };
