import type { ModelInfo, TokenUsage } from '@shared/types';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  /** Imagens anexadas à mensagem (visão). Só para modelos multimodais. */
  images?: ChatImage[];
}

export interface ChatImage {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  /** Conteúdo em base64 (sem prefixo data:). */
  base64: string;
}

export interface ChatRequest {
  model: string;
  system?: string;
  messages: ChatTurn[];
  maxTokens?: number;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  temperature?: number;
  signal?: AbortSignal;
  onDelta?: (text: string) => void;
}

export interface ChatResult {
  text: string;
  usage: TokenUsage;
  stopReason: string | null;
  /** Modelo que efetivamente respondeu (pode diferir em fallback server-side). */
  model: string;
}

/** Adaptador de chat. Cada provedor implementa esta interface — o núcleo não conhece SDKs. */
export interface ChatProvider {
  id: string;
  listModels(signal?: AbortSignal): Promise<ModelInfo[]>;
  /** Teste de conexão explícito e barato (listagem de modelos — não gera conteúdo nem custo). */
  testConnection(): Promise<string>;
  chat(req: ChatRequest): Promise<ChatResult>;
}
