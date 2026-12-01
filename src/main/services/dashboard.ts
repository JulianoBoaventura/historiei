import type { Job, LogEvent, Project, Publication } from '@shared/types';
import { all, get } from '../db/database';
import { listProjects } from './projects';
import { listJobs } from '../core/jobs';
import { queryLogs } from './logs';
import { listPublications } from './publishing';
import { providerStatuses } from './providers';
import { usageSummary, type UsageSummary } from './usage';
import { getUpdateState } from './updater';
import { listBackups } from './backup';

export interface DashboardSummary {
  recentProjects: Array<Project & { stories: number; assets: number }>;
  activeJobs: Job[];
  recentJobs: Job[];
  upcomingPublications: Publication[];
  recentActivity: LogEvent[];
  integrations: Array<{ id: string; label: string; configured: boolean; lastOk: boolean | null }>;
  usage: UsageSummary;
  counts: { projects: number; stories: number; characters: number; images: number; audios: number; videos: number };
  alerts: Array<{ level: 'info' | 'warn' | 'error'; message: string }>;
}

export function dashboardSummary(): DashboardSummary {
  const projects = listProjects(false).slice(0, 6).map((p) => ({
    ...p,
    stories: get<{ n: number }>('SELECT COUNT(*) n FROM stories WHERE project_id = ?', p.id)?.n ?? 0,
    assets: get<{ n: number }>('SELECT COUNT(*) n FROM assets WHERE project_id = ?', p.id)?.n ?? 0,
  }));
  const count = (sql: string) => get<{ n: number }>(sql)?.n ?? 0;
  const integrations = providerStatuses().map((p) => ({ id: p.id, label: p.label, configured: p.configured, lastOk: p.lastTest ? p.lastTest.ok : null }));
  const alerts: DashboardSummary['alerts'] = [];
  if (!integrations.some((i) => i.configured)) alerts.push({ level: 'info', message: 'Nenhum provedor de IA configurado. Cadastre uma chave em Configurações → Provedores para usar chat, imagens e áudio.' });
  for (const i of integrations) if (i.configured && i.lastOk === false) alerts.push({ level: 'error', message: `${i.label}: o último teste de conexão falhou.` });
  const up = getUpdateState();
  if (up.status === 'available' || up.status === 'downloaded') alerts.push({ level: 'info', message: up.message });
  const interrupted = count("SELECT COUNT(*) n FROM jobs WHERE status = 'interrupted'");
  if (interrupted) alerts.push({ level: 'warn', message: `${interrupted} tarefa(s) foram interrompidas quando o app fechou. Veja em Tarefas.` });
  if (!listBackups().length) alerts.push({ level: 'warn', message: 'Nenhum backup encontrado. Crie um em Backup e restauração.' });
  return {
    recentProjects: projects,
    activeJobs: listJobs(true, 20),
    recentJobs: listJobs(false, 8),
    upcomingPublications: listPublications().filter((p) => p.status === 'scheduled' || p.status === 'processing').slice(0, 8),
    recentActivity: queryLogs({ limit: 12, offset: 0, levels: ['info', 'warn', 'error'] }).items,
    integrations,
    usage: usageSummary(30),
    counts: {
      projects: count("SELECT COUNT(*) n FROM projects WHERE status = 'active'"),
      stories: count('SELECT COUNT(*) n FROM stories'),
      characters: count('SELECT COUNT(*) n FROM characters'),
      images: count("SELECT COUNT(*) n FROM assets WHERE kind = 'image'"),
      audios: count("SELECT COUNT(*) n FROM assets WHERE kind = 'audio'"),
      videos: count("SELECT COUNT(*) n FROM assets WHERE kind = 'video'"),
    },
    alerts,
  };
}

export { all };
