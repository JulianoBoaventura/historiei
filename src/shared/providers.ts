import type { ProviderCapability } from './types';

/**
 * Catálogo estático de provedores suportados. Nenhum modelo é listado aqui:
 * modelos de chat vêm da API de listagem de cada provedor (catálogo vivo).
 */
export interface ProviderDefinition {
  id: string;
  label: string;
  capabilities: ProviderCapability[];
  fields: Array<{ key: string; label: string; secret: boolean; placeholder?: string }>;
  docsUrl: string;
  keyUrl: string;
  notes: string;
  /** Dados enviados a este serviço (transparência de privacidade). */
  dataSent: string;
}

export const PROVIDERS: ProviderDefinition[] = [
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    capabilities: ['chat'],
    fields: [{ key: 'apiKey', label: 'Chave de API', secret: true, placeholder: 'sk-ant-...' }],
    docsUrl: 'https://docs.claude.com/',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    notes: 'Chat, roteiros e assistência narrativa. Modelos listados pela API /v1/models da sua conta.',
    dataSent: 'Mensagens do chat, contexto do projeto selecionado e instruções das ferramentas de escrita.',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    capabilities: ['chat', 'image', 'tts', 'stt'],
    fields: [{ key: 'apiKey', label: 'Chave de API', secret: true, placeholder: 'sk-...' }],
    docsUrl: 'https://platform.openai.com/docs',
    keyUrl: 'https://platform.openai.com/api-keys',
    notes: 'Chat, geração de imagens, narração (TTS) e transcrição. Alguns modelos de imagem exigem verificação da organização.',
    dataSent: 'Mensagens, prompts de imagem, textos para narração e arquivos de áudio/vídeo enviados para transcrição.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    capabilities: ['chat', 'image'],
    fields: [{ key: 'apiKey', label: 'Chave de API (Google AI Studio)', secret: true, placeholder: 'AIza...' }],
    docsUrl: 'https://ai.google.dev/gemini-api/docs',
    keyUrl: 'https://aistudio.google.com/apikey',
    notes: 'Chat e geração de imagens (modelos com saída de imagem). Disponibilidade varia por região e conta.',
    dataSent: 'Mensagens do chat e prompts de imagem.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    capabilities: ['chat'],
    fields: [{ key: 'apiKey', label: 'Chave de API', secret: true, placeholder: 'sk-or-...' }],
    docsUrl: 'https://openrouter.ai/docs',
    keyUrl: 'https://openrouter.ai/keys',
    notes: 'Acesso a vários modelos por uma API compatível com OpenAI. Custos são cobrados pelo OpenRouter.',
    dataSent: 'Mensagens do chat (repassadas ao provedor do modelo escolhido).',
  },
  {
    id: 'elevenlabs',
    label: 'ElevenLabs',
    capabilities: ['tts', 'stt'],
    fields: [{ key: 'apiKey', label: 'Chave de API', secret: true }],
    docsUrl: 'https://elevenlabs.io/docs',
    keyUrl: 'https://elevenlabs.io/app/settings/api-keys',
    notes:
      'Narração com marcação de tempo por caractere (legendas palavra por palavra) e transcrição. Use apenas vozes que você tem direito de usar.',
    dataSent: 'Textos para narração e arquivos de áudio/vídeo enviados para transcrição.',
  },
  {
    id: 'zernio',
    label: 'Zernio',
    capabilities: ['publish'],
    fields: [{ key: 'apiKey', label: 'Chave de API', secret: true }],
    docsUrl: 'https://docs.zernio.com',
    keyUrl: 'https://zernio.com',
    notes:
      'Agendamento e publicação em redes sociais. As contas e redes disponíveis são lidas da sua conta Zernio. Nenhuma publicação é feita sem sua confirmação.',
    dataSent: 'Vídeos/imagens que você escolher publicar, textos, hashtags e datas de agendamento.',
  },
];

export function getProviderDef(id: string): ProviderDefinition | undefined {
  return PROVIDERS.find((p) => p.id === id);
}
