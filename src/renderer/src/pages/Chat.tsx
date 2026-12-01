import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  MessageSquare, Plus, Send, Square, RotateCcw, Copy, Pencil, Trash2, Download, BookmarkPlus, Settings2, Link2, AlertTriangle, Check,
} from 'lucide-react';
import type { Character, ChatMessage, ContextRef, Conversation, Story, WorldEntry } from '@shared/types';
import { api, onEvent, relativeTime } from '../lib/api';
import { useApp, useCurrentProject, reportError } from '../store/app';
import { Badge, Button, Field, Modal, Select, Textarea, cx, Empty, KeyHint } from '../components/ui';
import { ChatModelPicker, ProviderNotice } from '../components/common';
import { Markdown } from '../components/Markdown';
import { confirmDialog } from '../components/dialogs';

type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export function ChatPage() {
  const project = useCurrentProject();
  const settings = useApp((s) => s.settings);
  const toast = useApp((s) => s.toast);
  const [params, setParams] = useSearchParams();
  const [scope, setScope] = useState<'project' | 'all'>('project');
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(params.get('id'));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [effort, setEffort] = useState<Effort | ''>('');
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [saveMsg, setSaveMsg] = useState<ChatMessage | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const active = convs.find((c) => c.id === activeId) ?? null;
  const streaming = messages.find((m) => m.status === 'streaming');

  const loadConvs = async () => {
    try {
      const list = await api<Conversation[]>('chat.conversations.list', { projectId: scope === 'project' ? (project?.id ?? null) : undefined });
      setConvs(list);
      // A conversa aberta precisa estar na lista atual (troca de projeto ou de escopo).
      setActiveId((cur) => (cur && list.some((c) => c.id === cur) ? cur : (list[0]?.id ?? null)));
    } catch (err) {
      reportError(err);
    }
  };
  useEffect(() => {
    void loadConvs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, project?.id]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    if (params.get('id') !== activeId) setParams({ id: activeId }, { replace: true });
    stick.current = true;
    let stale = false;
    setMessages([]);
    api<ChatMessage[]>('chat.messages.list', { conversationId: activeId })
      .then((ms) => {
        // Ignora a resposta se o usuário já trocou de conversa.
        if (!stale) setMessages(ms);
      })
      .catch((err) => !stale && reportError(err, 'Não foi possível carregar as mensagens'));
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  // Abrir uma conversa pela busca global estando já no chat.
  useEffect(() => {
    const id = params.get('id');
    if (id && id !== activeId) setActiveId(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    const offDelta = onEvent<{ messageId: string; conversationId: string; delta: string }>('chat:delta', (d) => {
      if (d.conversationId !== activeId) return;
      setMessages((ms) => ms.map((m) => (m.id === d.messageId ? { ...m, content: m.content + d.delta } : m)));
    });
    const offDone = onEvent<ChatMessage>('chat:done', (m) => {
      if (m.conversationId !== activeId) return;
      setMessages((ms) => ms.map((x) => (x.id === m.id ? m : x)));
      void loadConvs();
    });
    return () => {
      offDelta();
      offDone();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const newConversation = async () => {
    try {
      const c = await api<Conversation>('chat.conversations.create', {
        projectId: project?.id ?? null,
        title: 'Nova conversa',
        providerId: active?.providerId ?? settings?.defaultChatProvider ?? 'anthropic',
        model: active?.model ?? settings?.defaultChatModel ?? '',
      });
      setConvs((cs) => [c, ...cs]);
      setActiveId(c.id);
    } catch (err) {
      reportError(err);
    }
  };

  const updateConv = async (patch: Partial<Conversation>) => {
    if (!active) return;
    try {
      const c = await api<Conversation>('chat.conversations.update', { id: active.id, patch });
      setConvs((cs) => cs.map((x) => (x.id === c.id ? c : x)));
    } catch (err) {
      reportError(err);
    }
  };

  const send = async () => {
    const content = draft.trim();
    if (!content || streaming) return;
    let convId = activeId;
    if (!convId) {
      await newConversation();
      return;
    }
    try {
      stick.current = true;
      const r = await api<{ user: ChatMessage; assistant: ChatMessage }>('chat.send', { conversationId: convId, content, params: effort ? { effort } : {} });
      setMessages((ms) => [...ms, r.user, r.assistant]);
      setDraft('');
      convId = null;
    } catch (err) {
      reportError(err, 'Não foi possível enviar');
    }
  };

  const regenerate = async () => {
    if (!active) return;
    try {
      const m = await api<ChatMessage>('chat.regenerate', { conversationId: active.id });
      const list = await api<ChatMessage[]>('chat.messages.list', { conversationId: active.id });
      setMessages(list.map((x) => (x.id === m.id ? m : x)));
    } catch (err) {
      reportError(err);
    }
  };

  const removeConv = async (c: Conversation) => {
    if (!(await confirmDialog({ title: 'Excluir conversa', message: `Excluir "${c.title}" e todas as mensagens? Esta ação não pode ser desfeita.`, danger: true, confirmLabel: 'Excluir' }))) return;
    try {
      await api('chat.conversations.delete', { id: c.id });
      setConvs((cs) => cs.filter((x) => x.id !== c.id));
      if (activeId === c.id) setActiveId(null);
    } catch (err) {
      reportError(err);
    }
  };

  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');

  return (
    <div className="-mx-6 -my-5 flex h-[calc(100%+2.5rem)] min-h-0">
      {/* Conversas */}
      <aside className="flex w-56 shrink-0 flex-col border-r border-line bg-panel xl:w-72">
        <div className="space-y-2 border-b border-line p-3">
          <Button variant="primary" className="w-full justify-center" onClick={newConversation} icon={<Plus className="h-4 w-4" />}>
            Nova conversa
          </Button>
          <Select aria-label="Filtro" value={scope} onChange={(e) => setScope(e.target.value as 'project' | 'all')} className="h-8 text-xs">
            <option value="project">{project ? `Projeto: ${project.name}` : 'Sem projeto'}</option>
            <option value="all">Todas as conversas</option>
          </Select>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {convs.length === 0 && <p className="p-3 text-xs text-muted">Nenhuma conversa ainda.</p>}
          {convs.map((c) => (
            <div
              key={c.id}
              role="button"
              tabIndex={0}
              aria-current={c.id === activeId ? 'true' : undefined}
              className={cx('group flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm', c.id === activeId ? 'bg-elev text-fg' : 'text-muted hover:bg-panel-2 hover:text-fg')}
              onClick={() => setActiveId(c.id)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), setActiveId(c.id))}
            >
              <MessageSquare className="h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate">{c.title}</div>
                <div className="truncate text-[11px] text-faint">
                  {c.model || 'sem modelo'} · {relativeTime(c.updatedAt)}
                </div>
              </div>
              <button
                type="button"
                aria-label="Excluir conversa"
                className="opacity-0 transition focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
                onClick={(e) => {
                  e.stopPropagation();
                  void removeConv(c);
                }}
              >
                <Trash2 className="h-3.5 w-3.5 text-faint hover:text-err" />
              </button>
            </div>
          ))}
        </div>
      </aside>

      {/* Conversa ativa */}
      <section className="flex min-w-0 flex-1 flex-col">
        {!active ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <div className="w-full max-w-lg">
              <ProviderNotice capability="chat" />
              <Empty icon={<MessageSquare className="h-8 w-8" />} title="Converse com a IA sobre sua história" action={<Button variant="primary" onClick={newConversation}>Começar conversa</Button>}>
                Use o contexto do projeto (histórias, personagens e universo) para manter consistência. As respostas vêm do provedor escolhido, em tempo real.
              </Empty>
            </div>
          </div>
        ) : (
          <>
            <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
              <input
                aria-label="Título da conversa"
                className="min-w-40 flex-1 bg-transparent text-sm font-semibold outline-none"
                defaultValue={active.title}
                key={active.id}
                onBlur={(e) => e.target.value.trim() && e.target.value !== active.title && updateConv({ title: e.target.value.trim() })}
              />
              <ChatModelPicker compact providerId={active.providerId} model={active.model} onChange={(providerId, model) => updateConv({ providerId, model })} />
              <Select aria-label="Esforço" value={effort} onChange={(e) => setEffort(e.target.value as Effort | '')} className="w-36" title="Nível de esforço (somente modelos que suportam)">
                <option value="">Esforço padrão</option>
                <option value="low">Esforço baixo</option>
                <option value="medium">Esforço médio</option>
                <option value="high">Esforço alto</option>
                <option value="xhigh">Esforço muito alto</option>
                <option value="max">Esforço máximo</option>
              </Select>
              <Button size="icon" variant="ghost" title="Contexto e instruções" aria-label="Contexto e instruções" onClick={() => setShowSettings(true)}>
                <Settings2 className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="ghost" title="Exportar (Markdown)" aria-label="Exportar" onClick={() => api<{ saved: string | null }>('chat.export', { conversationId: active.id, format: 'md' }).then((r) => r.saved && toast({ kind: 'success', title: 'Conversa exportada', detail: r.saved })).catch(reportError)}>
                <Download className="h-4 w-4" />
              </Button>
            </header>
            {active.contextRefs.length > 0 && (
              <div className="flex items-center gap-2 border-b border-line bg-panel-2 px-4 py-1.5 text-xs text-muted">
                <Link2 className="h-3.5 w-3.5" /> {active.contextRefs.length} item(ns) de contexto anexados a esta conversa
              </div>
            )}
            <div
              ref={listRef}
              className="flex-1 overflow-y-auto px-4 py-5"
              onScroll={(e) => {
                const el = e.currentTarget;
                stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
              }}
            >
              <div className="mx-auto max-w-3xl space-y-5">
                {messages.length === 0 && <p className="text-center text-sm text-muted">Envie a primeira mensagem. Dica: anexe o contexto do projeto em ⚙️.</p>}
                {messages.map((m) => (
                  <MessageBubble
                    key={m.id}
                    m={m}
                    isLastAssistant={m.id === lastAssistant?.id}
                    busy={!!streaming}
                    onEdit={() => setEditing(m)}
                    onRegenerate={regenerate}
                    onSave={() => setSaveMsg(m)}
                    onCancel={() => api('chat.cancel', { messageId: m.id }).catch(reportError)}
                  />
                ))}
              </div>
            </div>
            <footer className="border-t border-line p-3">
              <div className="mx-auto flex max-w-3xl items-end gap-2">
                <Textarea
                  aria-label="Mensagem"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder="Escreva sua mensagem…"
                  className="max-h-60 min-h-11 flex-1"
                  rows={2}
                />
                {streaming ? (
                  <Button variant="danger" onClick={() => api('chat.cancel', { messageId: streaming.id }).catch(reportError)} icon={<Square className="h-4 w-4" />}>
                    Parar
                  </Button>
                ) : (
                  <Button variant="primary" onClick={send} disabled={!draft.trim() || !active.model} icon={<Send className="h-4 w-4" />}>
                    Enviar
                  </Button>
                )}
              </div>
              <div className="mx-auto mt-1.5 flex max-w-3xl justify-between text-[11px] text-faint">
                <span>
                  <KeyHint>Enter</KeyHint> envia · <KeyHint>Shift+Enter</KeyHint> quebra linha
                </span>
                {!active.model && <span className="text-warn">Selecione um modelo para enviar.</span>}
              </div>
            </footer>
          </>
        )}
      </section>

      {active && showSettings && <ConversationSettings conv={active} projectId={project?.id ?? null} onClose={() => setShowSettings(false)} onSave={updateConv} />}
      {editing && (
        <EditModal
          message={editing}
          onClose={() => setEditing(null)}
          onSubmit={async (content) => {
            try {
              await api('chat.editAndResend', { messageId: editing.id, content });
              setMessages(await api<ChatMessage[]>('chat.messages.list', { conversationId: editing.conversationId }));
              setEditing(null);
            } catch (err) {
              reportError(err);
            }
          }}
        />
      )}
      {saveMsg && project && <SaveToStoryModal message={saveMsg} projectId={project.id} onClose={() => setSaveMsg(null)} />}
    </div>
  );
}

function MessageBubble({
  m, isLastAssistant, busy, onEdit, onRegenerate, onSave, onCancel,
}: {
  m: ChatMessage;
  isLastAssistant: boolean;
  busy: boolean;
  onEdit: () => void;
  onRegenerate: () => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(m.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  if (m.role === 'user')
    return (
      <div className="group flex justify-end">
        <div className="max-w-[85%]">
          <div className="whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent/15 px-4 py-2.5 text-sm">{m.content}</div>
          <div className="mt-1 flex justify-end gap-1 opacity-0 transition focus-within:opacity-100 group-hover:opacity-100">
            <Button size="sm" variant="ghost" onClick={copy} icon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}>
              Copiar
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={onEdit} icon={<Pencil className="h-3.5 w-3.5" />}>
              Editar e reenviar
            </Button>
          </div>
        </div>
      </div>
    );
  return (
    <div className="group">
      <div className="mb-1 flex items-center gap-2 text-[11px] text-faint">
        <span className="font-medium text-muted">{m.model ?? 'Assistente'}</span>
        {m.status === 'streaming' && <Badge tone="accent">gerando…</Badge>}
        {m.status === 'cancelled' && <Badge tone="warn">cancelada</Badge>}
        {m.usage && (m.usage.inputTokens != null || m.usage.outputTokens != null) && (
          <span>
            {m.usage.inputTokens ?? '?'} → {m.usage.outputTokens ?? '?'} tokens
          </span>
        )}
      </div>
      {m.content ? (
        <div className="prose-chat text-sm">
          <Markdown text={m.content} />
        </div>
      ) : m.status === 'streaming' ? (
        <div className="flex gap-1 py-2" aria-label="Gerando resposta">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" style={{ animationDelay: `${i * 150}ms` }} />
          ))}
        </div>
      ) : null}
      {m.status === 'error' && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-err/30 bg-err/10 px-3 py-2 text-sm text-err">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {m.error}
        </div>
      )}
      <div className="mt-1.5 flex gap-1 opacity-0 transition focus-within:opacity-100 group-hover:opacity-100">
        {m.status === 'streaming' ? (
          <Button size="sm" variant="ghost" onClick={onCancel} icon={<Square className="h-3.5 w-3.5" />}>
            Parar
          </Button>
        ) : (
          <>
            <Button size="sm" variant="ghost" onClick={copy} disabled={!m.content} icon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}>
              Copiar
            </Button>
            {isLastAssistant && (
              <Button size="sm" variant="ghost" onClick={onRegenerate} disabled={busy} icon={<RotateCcw className="h-3.5 w-3.5" />}>
                Regenerar
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={onSave} disabled={!m.content} icon={<BookmarkPlus className="h-3.5 w-3.5" />}>
              Salvar na história
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function EditModal({ message, onClose, onSubmit }: { message: ChatMessage; onClose: () => void; onSubmit: (c: string) => Promise<void> }) {
  const [text, setText] = useState(message.content);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onClose={onClose}
      title="Editar e reenviar"
      width="max-w-2xl"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={busy} disabled={!text.trim()} onClick={async () => {
            setBusy(true);
            await onSubmit(text.trim());
            setBusy(false);
          }}>
            Reenviar
          </Button>
        </>
      }
    >
      <p className="mb-3 text-xs text-muted">As mensagens posteriores a esta serão substituídas pela nova resposta.</p>
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} />
    </Modal>
  );
}

function ConversationSettings({ conv, projectId, onClose, onSave }: { conv: Conversation; projectId: string | null; onClose: () => void; onSave: (p: Partial<Conversation>) => Promise<void> }) {
  const [systemPrompt, setSystemPrompt] = useState(conv.systemPrompt);
  const [refs, setRefs] = useState<ContextRef[]>(conv.contextRefs);
  const [stories, setStories] = useState<Story[]>([]);
  const [chars, setChars] = useState<Character[]>([]);
  const [world, setWorld] = useState<WorldEntry[]>([]);
  useEffect(() => {
    if (!projectId) return;
    Promise.all([
      api<Story[]>('stories.list', { projectId }),
      api<Character[]>('characters.list', { projectId }),
      api<WorldEntry[]>('world.list', { projectId }),
    ])
      .then(([s, c, w]) => {
        setStories(s);
        setChars(c);
        setWorld(w);
      })
      .catch(reportError);
  }, [projectId]);
  const has = (r: ContextRef) => refs.some((x) => x.type === r.type && x.id === r.id);
  const toggle = (r: ContextRef) => setRefs((rs) => (has(r) ? rs.filter((x) => !(x.type === r.type && x.id === r.id)) : [...rs, r]));
  const groups = useMemo(
    () => [
      { label: 'Projeto', items: projectId ? [{ ref: { type: 'project' as const, id: projectId }, label: 'Dados do projeto atual' }] : [] },
      { label: 'Histórias', items: stories.map((s) => ({ ref: { type: 'story' as const, id: s.id }, label: s.title })) },
      { label: 'Personagens', items: chars.map((c) => ({ ref: { type: 'character' as const, id: c.id }, label: c.name })) },
      { label: 'Universo', items: world.map((w) => ({ ref: { type: 'world' as const, id: w.id }, label: `${w.title}${w.canonical ? ' (canônico)' : ''}` })) },
    ],
    [projectId, stories, chars, world],
  );
  return (
    <Modal
      open
      onClose={onClose}
      title="Contexto e instruções da conversa"
      width="max-w-2xl"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            onClick={async () => {
              await onSave({ systemPrompt, contextRefs: refs });
              onClose();
            }}
          >
            Salvar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Instruções do sistema (opcional)" hint="Somadas às instruções padrão do HISTORIEI. Ex.: “Responda como um roteirista de documentários curtos para TikTok”.">
          <Textarea value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} rows={4} />
        </Field>
        <div>
          <div className="mb-2 text-xs font-medium text-muted">Contexto anexado (enviado ao provedor em cada mensagem)</div>
          {!projectId && <p className="text-sm text-muted">Selecione um projeto para anexar contexto.</p>}
          <div className="space-y-3">
            {groups.map(
              (g) =>
                g.items.length > 0 && (
                  <div key={g.label}>
                    <div className="mb-1 text-[11px] uppercase tracking-wide text-faint">{g.label}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {g.items.map((it) => (
                        <button
                          key={it.ref.type + it.ref.id}
                          type="button"
                          onClick={() => toggle(it.ref)}
                          className={cx('rounded-full border px-2.5 py-1 text-xs transition', has(it.ref) ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-fg')}
                        >
                          {it.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ),
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function SaveToStoryModal({ message, projectId, onClose }: { message: ChatMessage; projectId: string; onClose: () => void }) {
  const [stories, setStories] = useState<Story[]>([]);
  const [storyId, setStoryId] = useState('');
  const [field, setField] = useState<'script' | 'synopsis' | 'structure'>('script');
  const toast = useApp((s) => s.toast);
  useEffect(() => {
    api<Story[]>('stories.list', { projectId })
      .then((s) => {
        setStories(s);
        setStoryId(s[0]?.id ?? '');
      })
      .catch(reportError);
  }, [projectId]);
  return (
    <Modal
      open
      onClose={onClose}
      title="Salvar resposta na história"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            disabled={!storyId}
            onClick={async () => {
              try {
                await api('chat.saveToStory', { messageId: message.id, storyId, field });
                toast({ kind: 'success', title: 'Texto adicionado à história', detail: 'Uma versão anterior foi guardada no histórico.' });
                onClose();
              } catch (err) {
                reportError(err);
              }
            }}
          >
            Salvar
          </Button>
        </>
      }
    >
      {stories.length === 0 ? (
        <p className="text-sm text-muted">Este projeto ainda não tem histórias. Crie uma em Histórias.</p>
      ) : (
        <div className="space-y-3">
          <Field label="História">
            <Select value={storyId} onChange={(e) => setStoryId(e.target.value)}>
              {stories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Adicionar ao campo" hint="O texto é acrescentado ao final do campo; nada é apagado.">
            <Select value={field} onChange={(e) => setField(e.target.value as typeof field)}>
              <option value="script">Roteiro</option>
              <option value="synopsis">Sinopse</option>
              <option value="structure">Estrutura</option>
            </Select>
          </Field>
        </div>
      )}
    </Modal>
  );
}
