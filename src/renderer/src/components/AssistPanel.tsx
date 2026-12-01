import { useEffect, useState } from 'react';
import { Wand2, Copy, Replace, ListPlus, Check } from 'lucide-react';
import type { IpcInput } from '@shared/ipc';
import { api } from '../lib/api';
import { useApp, reportError } from '../store/app';
import { Button, Field, Select, Textarea } from './ui';
import { ChatModelPicker } from './common';
import { Markdown } from './Markdown';

export type AssistTask = IpcInput<'ai.assist'>['task'];

export const TASK_LABEL: Record<AssistTask, string> = {
  logline: 'Logline (3 opções)',
  synopsis: 'Sinopse',
  structure: 'Estrutura (atos / viral)',
  script: 'Roteiro para narração',
  scenes: 'Dividir em cenas (cria cenas)',
  dialogue: 'Diálogos',
  narration: 'Narração em off',
  rewrite: 'Reescrever',
  variations: 'Variações (3)',
  continuity: 'Verificar continuidade',
  character: 'Ficha de personagem',
  visual_prompt: 'Prompt de imagem',
  shorten: 'Encurtar ~20%',
  hook_loop: 'Ganchos + loop final',
  caption_post: 'Legenda da publicação',
  free: 'Livre',
};

/**
 * Painel do assistente de escrita. Executa a tarefa com o provedor/modelo escolhido
 * e devolve o texto para o chamador decidir (substituir, acrescentar, criar cenas).
 * Nada é aplicado automaticamente.
 */
export function AssistPanel({
  tasks, defaultTask, projectId, getInput, contextRefs, onReplace, onAppend, onScenes, compact,
}: {
  tasks: AssistTask[];
  defaultTask?: AssistTask;
  projectId: string | null;
  getInput: (task: AssistTask) => string;
  contextRefs: IpcInput<'ai.assist'>['contextRefs'];
  onReplace?: (text: string, task: AssistTask) => void;
  onAppend?: (text: string, task: AssistTask) => void;
  onScenes?: (text: string) => Promise<void>;
  compact?: boolean;
}) {
  const settings = useApp((s) => s.settings);
  const [providerId, setProviderId] = useState(settings?.defaultChatProvider ?? 'anthropic');
  const [model, setModel] = useState(settings?.defaultChatModel ?? '');
  const [task, setTask] = useState<AssistTask>(defaultTask ?? tasks[0]!);
  const [instructions, setInstructions] = useState('');
  const [result, setResult] = useState<{ text: string; task: AssistTask; usage?: { inputTokens?: number; outputTokens?: number } } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  // Acompanha a aba/campo em que o usuário está (ex.: Roteiro → tarefa "Roteiro").
  useEffect(() => {
    if (defaultTask && tasks.includes(defaultTask)) setTask(defaultTask);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultTask]);
  /** Tarefas de análise: o resultado é um relatório, não um texto para colocar no campo. */
  const analysis = result?.task === 'continuity';

  const run = async () => {
    setBusy(true);
    try {
      const r = await api<{ text: string; model: string; usage: { inputTokens?: number; outputTokens?: number } }>('ai.assist', {
        providerId,
        model,
        task,
        projectId,
        input: getInput(task),
        instructions,
        contextRefs,
      });
      setResult({ text: r.text, task, usage: r.usage });
    } catch (err) {
      reportError(err, 'O assistente não conseguiu concluir');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <ChatModelPicker
        stacked={compact}
        providerId={providerId}
        model={model}
        onChange={(p, m) => {
          setProviderId(p);
          setModel(m);
        }}
      />
      <Field label="Tarefa">
        <Select value={task} onChange={(e) => setTask(e.target.value as AssistTask)}>
          {tasks.map((t) => (
            <option key={t} value={t}>
              {TASK_LABEL[t]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Instruções adicionais (opcional)">
        <Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={2} placeholder="Ex.: tom mais misterioso, 60 a 75 segundos, público jovem…" />
      </Field>
      <Button variant="primary" className="w-full justify-center" loading={busy} disabled={!model} onClick={run} icon={<Wand2 className="h-4 w-4" />}>
        {busy ? 'Gerando…' : 'Gerar com IA'}
      </Button>
      {!model && <p className="text-[11px] text-faint">Escolha um provedor configurado e um modelo para gerar. As chaves ficam em Configurações → Provedores.</p>}
      {result && (
        <div className="space-y-2 rounded-lg border border-line bg-panel-2 p-3">
          <div className="max-h-96 overflow-y-auto text-sm">
            {result.task === 'scenes' ? <pre className="whitespace-pre-wrap font-mono text-xs">{result.text}</pre> : <div className="prose-chat"><Markdown text={result.text} /></div>}
          </div>
          {result.usage && (
            <div className="text-[11px] text-faint">
              {result.usage.inputTokens ?? '?'} → {result.usage.outputTokens ?? '?'} tokens
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            {result.task === 'scenes' && onScenes && (
              <Button size="sm" variant="primary" onClick={() => onScenes(result.text).catch(reportError)} icon={<ListPlus className="h-3.5 w-3.5" />}>
                Criar cenas
              </Button>
            )}
            {onReplace && result.task !== 'scenes' && !analysis && (
              <Button size="sm" onClick={() => onReplace(result.text, result.task)} icon={<Replace className="h-3.5 w-3.5" />}>
                Substituir
              </Button>
            )}
            {onAppend && result.task !== 'scenes' && !analysis && (
              <Button size="sm" onClick={() => onAppend(result.text, result.task)} icon={<ListPlus className="h-3.5 w-3.5" />}>
                Acrescentar
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                await navigator.clipboard.writeText(result.text);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              icon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            >
              Copiar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
