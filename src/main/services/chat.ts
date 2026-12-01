import type { ChatMessage, Conversation } from '@shared/types';
import { findById, findMany, insertObj, updateObj, type TableSpec } from '../db/mapper';
import { run } from '../db/database';
import { newCorrelationId, newId, nowIso } from '../core/ids';
import { AppError, notFound, toAppError } from '../core/errors';
import { bus } from '../core/events';
import { log, promptForLog } from '../core/logger';
import { getChatProvider } from '../providers/ai/registry';
import { buildContextBlock } from './context';
import { recordUsage } from './usage';
import { getStory, updateStory } from './narrative';

const CONV: TableSpec = { table: 'conversations', json: ['contextRefs'] };
const MSG: TableSpec = { table: 'messages', json: ['usage'] };

const inflight = new Map<string, AbortController>();

export const BASE_SYSTEM_PROMPT = `Você é o assistente criativo do HISTORIEI, um estúdio de produção audiovisual.
Responda em português do Brasil, salvo pedido contrário. Ajude com ideias, roteiros, cenas, diálogos, narração,
personagens, universos e prompts visuais. Respeite os fatos canônicos e as fichas de personagens fornecidos no contexto
e aponte quando um pedido os contradiz. Seja direto e use formatação Markdown quando ajudar a leitura.`;

export function listConversations(projectId?: string | null): Conversation[] {
  if (projectId === undefined) return findMany<Conversation>(CONV, 'ORDER BY updated_at DESC LIMIT 500');
  if (projectId === null) return findMany<Conversation>(CONV, 'WHERE project_id IS NULL ORDER BY updated_at DESC LIMIT 500');
  return findMany<Conversation>(CONV, 'WHERE project_id = ? ORDER BY updated_at DESC LIMIT 500', projectId);
}

export function getConversation(id: string): Conversation {
  const c = findById<Conversation>(CONV, id);
  if (!c) throw notFound('Conversa');
  return c;
}

export function createConversation(input: { projectId: string | null; title: string; providerId: string; model: string }): Conversation {
  const now = nowIso();
  const c: Conversation = {
    id: newId('cnv_'),
    projectId: input.projectId,
    title: input.title,
    providerId: input.providerId,
    model: input.model,
    systemPrompt: '',
    contextRefs: input.projectId ? [{ type: 'project', id: input.projectId }] : [],
    createdAt: now,
    updatedAt: now,
  };
  insertObj(CONV, c as unknown as Record<string, unknown>);
  log({ category: 'ai', action: 'chat.conversation.create', source: 'user', status: 'ok', projectId: input.projectId, message: `Conversa criada: ${input.title}` });
  return c;
}

export function updateConversation(id: string, patch: Partial<Conversation>): Conversation {
  getConversation(id);
  updateObj(CONV, id, { ...patch, updatedAt: nowIso() });
  return getConversation(id);
}

export function deleteConversation(id: string): void {
  const c = getConversation(id);
  for (const [mid, ctrl] of inflight) {
    if (listMessages(id).some((m) => m.id === mid)) ctrl.abort();
  }
  run('DELETE FROM conversations WHERE id = ?', id);
  log({ level: 'warn', category: 'ai', action: 'chat.conversation.delete', source: 'user', status: 'ok', projectId: c.projectId, message: `Conversa excluída: ${c.title}` });
}

export function listMessages(conversationId: string): ChatMessage[] {
  return findMany<ChatMessage>(MSG, 'WHERE conversation_id = ? ORDER BY created_at ASC, id ASC', conversationId);
}

function getMessage(id: string): ChatMessage {
  const m = findById<ChatMessage>(MSG, id);
  if (!m) throw notFound('Mensagem');
  return m;
}

function insertMessage(m: ChatMessage): void {
  insertObj(MSG, m as unknown as Record<string, unknown>);
}

export interface SendParams {
  maxTokens?: number;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  temperature?: number;
}

/** Envia a mensagem do usuário e inicia a resposta (streaming). Retorna as mensagens criadas imediatamente. */
export function sendMessage(conversationId: string, content: string, params: SendParams): { user: ChatMessage; assistant: ChatMessage } {
  const conv = getConversation(conversationId);
  if (!conv.model) throw new AppError('VALIDATION', 'Selecione um modelo antes de enviar.');
  const user: ChatMessage = {
    id: newId('msg_'),
    conversationId,
    role: 'user',
    content,
    status: 'complete',
    providerId: null,
    model: null,
    usage: null,
    error: null,
    createdAt: nowIso(),
  };
  insertMessage(user);
  if (listMessages(conversationId).length === 1 && conv.title === 'Nova conversa') {
    updateObj(CONV, conversationId, { title: content.replace(/\s+/g, ' ').slice(0, 60) });
  }
  const assistant = startAssistant(conv, params);
  return { user, assistant };
}

function startAssistant(conv: Conversation, params: SendParams = {}): ChatMessage {
  const assistant: ChatMessage = {
    id: newId('msg_'),
    conversationId: conv.id,
    role: 'assistant',
    content: '',
    status: 'streaming',
    providerId: conv.providerId,
    model: conv.model,
    usage: null,
    error: null,
    // +1ms garante ordenação após a mensagem do usuário
    createdAt: new Date(Date.now() + 1).toISOString(),
  };
  insertMessage(assistant);
  updateObj(CONV, conv.id, { updatedAt: nowIso() });
  void runCompletion(conv, assistant, params);
  return assistant;
}

async function runCompletion(conv: Conversation, assistant: ChatMessage, params: SendParams): Promise<void> {
  const controller = new AbortController();
  inflight.set(assistant.id, controller);
  const correlationId = newCorrelationId();
  const t0 = Date.now();
  const history = listMessages(conv.id).filter((m) => m.id !== assistant.id && (m.role === 'user' || m.status === 'complete') && m.content);
  const context = buildContextBlock(conv.contextRefs);
  const system = [BASE_SYSTEM_PROMPT, conv.systemPrompt, context && `# Contexto do projeto\n${context}`].filter(Boolean).join('\n\n');
  const lastUser = [...history].reverse().find((m) => m.role === 'user');
  let text = '';
  let pending = '';
  let flushTimer: NodeJS.Timeout | null = null;
  const flush = () => {
    if (pending) {
      bus.emitToRenderer('chat:delta', { messageId: assistant.id, conversationId: conv.id, delta: pending });
      pending = '';
    }
    flushTimer = null;
  };
  log({
    category: 'ai',
    action: 'chat.request',
    status: 'started',
    projectId: conv.projectId,
    correlationId,
    message: `Pedido de chat enviado a ${conv.providerId} (${conv.model}).`,
    details: { providerId: conv.providerId, model: conv.model, prompt: promptForLog(lastUser?.content), contextRefs: conv.contextRefs.length },
  });
  try {
    const provider = getChatProvider(conv.providerId);
    const result = await provider.chat({
      model: conv.model,
      system,
      messages: history.map((m) => ({ role: m.role, content: m.content })),
      maxTokens: params.maxTokens,
      effort: params.effort,
      temperature: params.temperature,
      signal: controller.signal,
      onDelta: (d) => {
        text += d;
        pending += d;
        if (!flushTimer) flushTimer = setTimeout(flush, 40);
      },
    });
    if (flushTimer) clearTimeout(flushTimer);
    flush();
    updateObj(MSG, assistant.id, { content: result.text || text, status: 'complete', usage: result.usage, model: result.model });
    recordUsage({ providerId: conv.providerId, model: result.model, operation: 'chat', usage: result.usage, projectId: conv.projectId, correlationId });
    log({
      category: 'ai',
      action: 'chat.response',
      status: 'ok',
      durationMs: Date.now() - t0,
      projectId: conv.projectId,
      correlationId,
      message: `Resposta recebida de ${conv.providerId} (${result.model}).`,
      details: { usage: result.usage, stopReason: result.stopReason },
    });
  } catch (err) {
    if (flushTimer) clearTimeout(flushTimer);
    flush();
    const e = controller.signal.aborted ? new AppError('CANCELLED', 'Geração cancelada.') : toAppError(err);
    const status = e.code === 'CANCELLED' ? 'cancelled' : 'error';
    updateObj(MSG, assistant.id, { content: text, status, error: e.hint ? `${e.message} ${e.hint}` : e.message });
    log({
      level: status === 'cancelled' ? 'warn' : 'error',
      category: 'ai',
      action: 'chat.response',
      status: status === 'cancelled' ? 'cancelled' : 'error',
      durationMs: Date.now() - t0,
      projectId: conv.projectId,
      correlationId,
      message: `Chat ${status === 'cancelled' ? 'cancelado' : 'falhou'} (${conv.providerId}/${conv.model}): ${e.message}`,
      details: { errorCode: e.code },
    });
  } finally {
    inflight.delete(assistant.id);
    bus.emitToRenderer('chat:done', getMessage(assistant.id));
  }
}

export function cancelMessage(messageId: string): boolean {
  const c = inflight.get(messageId);
  if (!c) return false;
  c.abort();
  return true;
}

/** Regenera a última resposta do assistente (a anterior é mantida no histórico do log, mas removida da conversa). */
export function regenerate(conversationId: string): ChatMessage {
  const conv = getConversation(conversationId);
  const msgs = listMessages(conversationId);
  const last = msgs[msgs.length - 1];
  if (!last) throw new AppError('VALIDATION', 'Conversa vazia.');
  if (last.role === 'assistant') {
    if (last.status === 'streaming') throw new AppError('CONFLICT', 'Aguarde a resposta atual terminar ou cancele-a.');
    run('DELETE FROM messages WHERE id = ?', last.id);
  }
  return startAssistant(conv);
}

/** Edita uma mensagem do usuário, descarta as mensagens seguintes e gera nova resposta. */
export function editAndResend(messageId: string, content: string): ChatMessage {
  const msg = getMessage(messageId);
  if (msg.role !== 'user') throw new AppError('VALIDATION', 'Somente mensagens do usuário podem ser editadas.');
  const conv = getConversation(msg.conversationId);
  const msgs = listMessages(conv.id);
  const idx = msgs.findIndex((m) => m.id === messageId);
  for (const m of msgs.slice(idx + 1)) {
    cancelMessage(m.id);
    run('DELETE FROM messages WHERE id = ?', m.id);
  }
  updateObj(MSG, messageId, { content });
  return startAssistant(conv);
}

export function exportConversation(conversationId: string, format: 'md' | 'json'): { fileName: string; content: string } {
  const conv = getConversation(conversationId);
  const msgs = listMessages(conversationId);
  const safe = conv.title.replace(/[^\p{L}\p{N}\- _]/gu, '').trim().replace(/\s+/g, '_') || 'conversa';
  if (format === 'json') return { fileName: `${safe}.json`, content: JSON.stringify({ conversation: conv, messages: msgs }, null, 2) };
  const body = msgs
    .map((m) => `### ${m.role === 'user' ? 'Você' : `Assistente (${m.providerId}/${m.model})`}\n_${m.createdAt}_\n\n${m.content}${m.error ? `\n\n> Erro: ${m.error}` : ''}`)
    .join('\n\n---\n\n');
  return { fileName: `${safe}.md`, content: `# ${conv.title}\n\n${body}\n` };
}

export function saveMessageToStory(messageId: string, storyId: string, field: 'script' | 'synopsis' | 'structure'): void {
  const m = getMessage(messageId);
  const s = getStory(storyId);
  const current = s[field];
  const next = current ? `${current}\n\n${m.content}` : m.content;
  updateStory(storyId, { [field]: next }, { origin: 'ai', note: `Conteúdo adicionado do chat (${m.providerId}/${m.model})` });
}

/** Marca respostas interrompidas por encerramento do app. */
export function recoverInterruptedMessages(): void {
  run("UPDATE messages SET status = 'error', error = 'Resposta interrompida: o aplicativo foi fechado durante a geração.' WHERE status = 'streaming'");
}

export function cancelAllChats(): void {
  for (const c of inflight.values()) c.abort();
}
