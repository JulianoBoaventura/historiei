import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import {
  LayoutDashboard, BookOpen, Users, Image, AudioLines, Film, FolderKanban, AlertTriangle, Info, XCircle, Plus, MessageSquare, Clapperboard, CalendarClock, Plug,
} from 'lucide-react';
import type { Job, LogEvent, Project, Publication } from '@shared/types';
import { api, formatDate, relativeTime } from '../lib/api';
import { useLoad } from '../lib/hooks';
import { useApp } from '../store/app';
import { Badge, Button, Card, Empty, PageHeader, Progress, Spinner, cx } from '../components/ui';

interface Summary {
  recentProjects: Array<Project & { stories: number; assets: number }>;
  activeJobs: Job[];
  recentJobs: Job[];
  upcomingPublications: Publication[];
  recentActivity: LogEvent[];
  integrations: Array<{ id: string; label: string; configured: boolean; lastOk: boolean | null }>;
  usage: { sinceDays: number; byProvider: Array<{ providerId: string; model: string; operations: number; inputTokens: number; outputTokens: number; estimatedCostUsd: number | null }>; totalEstimatedCostUsd: number | null };
  counts: { projects: number; stories: number; characters: number; images: number; audios: number; videos: number };
  alerts: Array<{ level: 'info' | 'warn' | 'error'; message: string }>;
}

export function DashboardPage() {
  const nav = useNavigate();
  const setProject = useApp((s) => s.setCurrentProject);
  const jobs = useApp((s) => s.jobs);
  const liveJobs = useMemo(() => Object.values(jobs).filter((j) => j.status === 'running' || j.status === 'queued'), [jobs]);
  const { data, loading, error, reload } = useLoad(() => api<Summary>('dashboard.summary'), [liveJobs.length], null as Summary | null);

  if (loading && !data) return <Spinner />;
  if (error || !data)
    return (
      <Empty title="Não foi possível carregar o painel" action={<Button onClick={reload}>Tentar novamente</Button>}>
        {error}
      </Empty>
    );

  const counts = [
    { label: 'Projetos', n: data.counts.projects, icon: <FolderKanban className="h-4 w-4" />, to: '/library' },
    { label: 'Histórias', n: data.counts.stories, icon: <BookOpen className="h-4 w-4" />, to: '/stories' },
    { label: 'Personagens', n: data.counts.characters, icon: <Users className="h-4 w-4" />, to: '/characters' },
    { label: 'Imagens', n: data.counts.images, icon: <Image className="h-4 w-4" />, to: '/images' },
    { label: 'Áudios', n: data.counts.audios, icon: <AudioLines className="h-4 w-4" />, to: '/audio' },
    { label: 'Vídeos', n: data.counts.videos, icon: <Film className="h-4 w-4" />, to: '/editor' },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={<LayoutDashboard className="h-5 w-5" />}
        title="Painel"
        subtitle="Visão geral do seu estúdio"
        actions={
          <>
            <Button onClick={() => nav('/chat')} icon={<MessageSquare className="h-4 w-4" />}>
              Conversar com a IA
            </Button>
            <Button onClick={() => nav('/editor')} icon={<Clapperboard className="h-4 w-4" />}>
              Abrir editor
            </Button>
            <Button variant="primary" onClick={() => nav('/library?new=1')} icon={<Plus className="h-4 w-4" />}>
              Novo projeto
            </Button>
          </>
        }
      />

      {data.alerts.length > 0 && (
        <div className="space-y-2">
          {data.alerts.map((a, i) => {
            const Icon = a.level === 'error' ? XCircle : a.level === 'warn' ? AlertTriangle : Info;
            return (
              <div
                key={i}
                className={cx(
                  'flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm',
                  a.level === 'error' ? 'border-err/30 bg-err/10' : a.level === 'warn' ? 'border-warn/30 bg-warn/10' : 'border-blue/30 bg-blue/10',
                )}
              >
                <Icon className={cx('h-4 w-4 shrink-0', a.level === 'error' ? 'text-err' : a.level === 'warn' ? 'text-warn' : 'text-blue')} />
                {a.message}
              </div>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {counts.map((c) => (
          <button key={c.label} type="button" onClick={() => nav(c.to)} className="rounded-xl border border-line bg-panel p-4 text-left transition hover:border-accent/50">
            <div className="flex items-center gap-2 text-xs text-muted">
              {c.icon}
              {c.label}
            </div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">{c.n}</div>
          </button>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Projetos recentes" className="xl:col-span-2" actions={<Button size="sm" variant="ghost" onClick={() => nav('/library')}>Ver todos</Button>}>
          {data.recentProjects.length === 0 ? (
            <Empty title="Nenhum projeto ainda" action={<Button variant="primary" onClick={() => nav('/library?new=1')}>Criar projeto</Button>} />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {data.recentProjects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setProject(p.id);
                    nav('/stories');
                  }}
                  className="rounded-lg border border-line bg-panel-2 p-3 text-left transition hover:border-accent/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{p.name}</span>
                    <Badge>{p.aspectRatio}</Badge>
                  </div>
                  <div className="mt-1 line-clamp-2 text-xs text-muted">{p.description || 'Sem descrição'}</div>
                  <div className="mt-2 flex gap-3 text-xs text-faint">
                    <span>{p.stories} história(s)</span>
                    <span>{p.assets} mídia(s)</span>
                    <span>{relativeTime(p.updatedAt)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card title="Tarefas em andamento" actions={<Button size="sm" variant="ghost" onClick={() => nav('/jobs')}>Fila</Button>}>
          {liveJobs.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma tarefa em execução.</p>
          ) : (
            <ul className="space-y-3">
              {liveJobs.slice(0, 6).map((j) => (
                <li key={j.id} className="space-y-1">
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="truncate">{j.title}</span>
                    <span className="text-xs text-muted">{Math.round(j.progress * 100)}%</span>
                  </div>
                  <Progress value={j.progress} />
                </li>
              ))}
            </ul>
          )}
          {data.recentJobs.filter((j) => j.status === 'failed').length > 0 && (
            <div className="mt-4 border-t border-line pt-3">
              <div className="mb-2 text-xs font-medium text-muted">Falhas recentes</div>
              {data.recentJobs
                .filter((j) => j.status === 'failed')
                .slice(0, 3)
                .map((j) => (
                  <div key={j.id} className="truncate text-xs text-err" title={j.error ?? ''}>
                    {j.title}: {j.error}
                  </div>
                ))}
            </div>
          )}
        </Card>

        <Card title="Próximas publicações" actions={<Button size="sm" variant="ghost" onClick={() => nav('/publish')}>Publicação</Button>}>
          {data.upcomingPublications.length === 0 ? (
            <p className="text-sm text-muted">Nada agendado.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.upcomingPublications.map((p) => (
                <li key={p.id} className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 shrink-0 text-accent" />
                  <span className="flex-1 truncate">{p.title || p.content.slice(0, 60) || 'Sem título'}</span>
                  <span className="text-xs text-muted">{formatDate(p.scheduledFor)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Integrações" actions={<Button size="sm" variant="ghost" onClick={() => nav('/settings?tab=providers')}>Configurar</Button>}>
          <ul className="space-y-2 text-sm">
            {data.integrations.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <Plug className="h-4 w-4 text-faint" />
                  {i.label}
                </span>
                {!i.configured ? (
                  <Badge>Não configurado</Badge>
                ) : i.lastOk === false ? (
                  <Badge tone="err">Último teste falhou</Badge>
                ) : i.lastOk ? (
                  <Badge tone="ok">Conectado</Badge>
                ) : (
                  <Badge tone="blue">Configurado (não testado)</Badge>
                )}
              </li>
            ))}
          </ul>
        </Card>

        <Card title={`Uso de IA (${data.usage.sinceDays} dias)`}>
          {data.usage.byProvider.length === 0 ? (
            <p className="text-sm text-muted">Nenhum uso registrado.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {data.usage.byProvider.slice(0, 6).map((u) => (
                <li key={`${u.providerId}:${u.model}`} className="flex justify-between gap-2">
                  <span className="truncate text-muted">
                    {u.providerId} · {u.model}
                  </span>
                  <span className="tabular-nums">{u.operations} op.</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-faint">
            {data.usage.totalEstimatedCostUsd != null
              ? `Custo estimado (com seus preços): US$ ${data.usage.totalEstimatedCostUsd.toFixed(2)}`
              : 'Custo não estimado: cadastre preços em Configurações → Custos para ver estimativas.'}
          </p>
        </Card>

        <Card title="Atividade recente" className="xl:col-span-3" actions={<Button size="sm" variant="ghost" onClick={() => nav('/logs')}>Logs</Button>}>
          {data.recentActivity.length === 0 ? (
            <p className="text-sm text-muted">Sem atividade.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {data.recentActivity.slice(0, 10).map((e) => (
                <li key={e.id} className="flex items-center gap-3 py-1.5">
                  <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', e.level === 'error' ? 'bg-err' : e.level === 'warn' ? 'bg-warn' : 'bg-ok')} />
                  <span className="flex-1 truncate">{e.message}</span>
                  <span className="shrink-0 text-xs text-faint">{relativeTime(e.ts)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
