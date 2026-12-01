import { HelpCircle, ExternalLink } from 'lucide-react';
import { useNavigate } from 'react-router';
import { api } from '../lib/api';
import { reportError } from '../store/app';
import { Button, Card, KeyHint, PageHeader } from '../components/ui';

const FLOW = [
  { t: '1. Projeto', d: 'Crie um projeto em Biblioteca e escolha o formato (9:16 para TikTok/Reels/Shorts) e um estilo visual.', to: '/library' },
  { t: '2. História', d: 'Em Histórias, escreva a ideia. O assistente gera logline, sinopse, estrutura viral (gancho → contexto → atos → virada → dado → pergunta em loop) e o roteiro.', to: '/stories' },
  { t: '3. Personagens e universo', d: 'Defina uma descrição visual fixa por personagem e marque fatos canônicos. A IA usa isso como contexto e na verificação de continuidade.', to: '/characters' },
  { t: '4. Cenas', d: '“Dividir em cenas” cria cenas com narração, descrição visual, prompt de imagem e movimento de câmera.', to: '/stories' },
  { t: '5. Imagens', d: 'Gere a imagem de cada cena (OpenAI ou Gemini) com o estilo do projeto, ou importe as suas.', to: '/images' },
  { t: '6. Narração e legendas', d: 'Gere a narração. Com ElevenLabs as legendas palavra por palavra saem sincronizadas; com outros, use Transcrição.', to: '/audio' },
  { t: '7. Editor', d: '“Montagem automática” distribui as imagens sobre a narração. Ajuste na timeline e renderize (−14 LUFS, versão celular e capa).', to: '/editor' },
  { t: '8. Publicação', d: 'Monte o post, escolha as contas da Zernio e agende. Nada é publicado sem sua confirmação.', to: '/publish' },
];

const SHORTCUTS: Array<[string, string]> = [
  ['Ctrl+K', 'Busca global'],
  ['Alt+1…9', 'Ir para as telas principais'],
  ['Enter / Shift+Enter', 'Enviar / quebrar linha no chat'],
  ['Espaço', 'Reproduzir/pausar no editor'],
  ['S', 'Dividir clipe no cursor'],
  ['Delete', 'Remover clipe selecionado'],
  ['Ctrl+Z / Ctrl+Y', 'Desfazer / refazer no editor'],
  ['Ctrl+S', 'Salvar a composição agora'],
];

const FAQ: Array<[string, string]> = [
  ['Uma função diz “não configurado”.', 'Configure a chave do provedor em Configurações → Provedores e chaves. O HISTORIEI nunca simula resultados.'],
  ['O render falha dizendo que o FFmpeg não foi encontrado.', 'Veja Saúde do sistema. Instale o FFmpeg ou aponte o executável em Configurações → Mídia.'],
  ['A legenda ficou sem fonte personalizada no vídeo.', 'A fonte precisa estar instalada no Windows. Use uma fonte do sistema ou instale a desejada.'],
  ['Erro 401/403 em um provedor.', 'A chave é inválida ou sem permissão para aquele modelo. Gere outra chave e use “Testar conexão”.'],
  ['Erro 429.', 'Limite de uso do provedor. Aguarde alguns minutos ou reduza tarefas simultâneas.'],
  ['Como levo meus dados para outro computador?', 'Faça um backup completo (com mídias) em Configurações → Backup e restaure no outro computador. As chaves precisam ser configuradas de novo.'],
  ['Onde ficam meus arquivos?', 'Na pasta de dados (Configurações → Sobre). Desinstalar o app não apaga essa pasta.'],
];

export function HelpPage() {
  const nav = useNavigate();
  return (
    <div className="max-w-5xl space-y-4">
      <PageHeader icon={<HelpCircle className="h-5 w-5" />} title="Ajuda" subtitle="Do roteiro ao vídeo publicado" />
      <Card title="Fluxo de produção">
        <ol className="grid gap-3 md:grid-cols-2">
          {FLOW.map((f) => (
            <li key={f.t}>
              <button type="button" onClick={() => nav(f.to)} className="w-full rounded-lg border border-line bg-panel-2 p-3 text-left transition hover:border-accent/50">
                <div className="text-sm font-medium">{f.t}</div>
                <div className="mt-1 text-xs text-muted">{f.d}</div>
              </button>
            </li>
          ))}
        </ol>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Atalhos de teclado">
          <ul className="space-y-1.5 text-sm">
            {SHORTCUTS.map(([k, d]) => (
              <li key={k} className="flex justify-between gap-3">
                <span className="text-muted">{d}</span>
                <KeyHint>{k}</KeyHint>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Dicas de vídeo curto">
          <ul className="list-disc space-y-1.5 pl-4 text-sm text-muted">
            <li>Gancho forte nos primeiros 3 segundos; a última frase reconecta com a primeira (loop).</li>
            <li>Números em dígitos e palavras-chave entre *asteriscos* ficam destacados na legenda.</li>
            <li>Prompts de imagem: cena primeiro, personagem curto no fim, sem pedir texto legível.</li>
            <li>Vozes lentas: encurte o roteiro ~20% para caber em 60–75 s.</li>
            <li>Horários com bom alcance no Brasil: 12–13h ou 19–21h.</li>
          </ul>
        </Card>
      </div>
      <Card title="Problemas comuns">
        <dl className="space-y-3 text-sm">
          {FAQ.map(([q, a]) => (
            <div key={q}>
              <dt className="font-medium">{q}</dt>
              <dd className="text-muted">{a}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => nav('/health')}>Saúde do sistema</Button>
          <Button onClick={() => nav('/logs')}>Logs e diagnóstico</Button>
          <Button variant="ghost" onClick={() => api('app.openExternal', { url: 'https://ffmpeg.org/download.html' }).catch(reportError)} icon={<ExternalLink className="h-4 w-4" />}>
            Baixar FFmpeg
          </Button>
        </div>
      </Card>
    </div>
  );
}
