import { create } from 'zustand';
import type { AppSettings, Job, Project, ProviderStatus } from '@shared/types';
import type { ProviderDefinition } from '@shared/providers';
import { api } from '../lib/api';

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'error' | 'warn';
  title: string;
  detail?: string;
}

interface AppState {
  ready: boolean;
  settings: AppSettings | null;
  appInfo: { version: string; dataDir: string; packaged: boolean; providers: ProviderDefinition[] } | null;
  projects: Project[];
  currentProjectId: string | null;
  providers: ProviderStatus[];
  jobs: Record<string, Job>;
  toasts: Toast[];
  init: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  refreshProviders: () => Promise<void>;
  setCurrentProject: (id: string | null) => void;
  updateSettings: (patch: Partial<AppSettings> | Record<string, unknown>) => Promise<void>;
  setSettings: (s: AppSettings) => void;
  upsertJob: (j: Job) => void;
  toast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: (id: number) => void;
}

let toastSeq = 1;
const LAST_PROJECT_KEY = 'historiei.lastProject';

export const useApp = create<AppState>((set, get) => ({
  ready: false,
  settings: null,
  appInfo: null,
  projects: [],
  currentProjectId: null,
  providers: [],
  jobs: {},
  toasts: [],

  async init() {
    const [settings, appInfo, projects, providers, jobs] = await Promise.all([
      api<AppSettings>('settings.get'),
      api<AppState['appInfo']>('app.info'),
      api<Project[]>('projects.list', { includeArchived: false }),
      api<ProviderStatus[]>('credentials.status'),
      api<Job[]>('jobs.list', { activeOnly: false, limit: 50 }),
    ]);
    let last: string | null = null;
    try {
      last = localStorage.getItem(LAST_PROJECT_KEY);
    } catch {
      /* armazenamento indisponível */
    }
    const current = projects.find((p) => p.id === last)?.id ?? projects[0]?.id ?? null;
    set({ settings, appInfo, projects, providers, currentProjectId: current, jobs: Object.fromEntries(jobs.map((j) => [j.id, j])), ready: true });
  },
  async refreshProjects() {
    const projects = await api<Project[]>('projects.list', { includeArchived: false });
    const cur = get().currentProjectId;
    set({ projects, currentProjectId: projects.some((p) => p.id === cur) ? cur : (projects[0]?.id ?? null) });
  },
  async refreshProviders() {
    set({ providers: await api<ProviderStatus[]>('credentials.status') });
  },
  setCurrentProject(id) {
    try {
      if (id) localStorage.setItem(LAST_PROJECT_KEY, id);
    } catch {
      /* ignora */
    }
    set({ currentProjectId: id });
  },
  async updateSettings(patch) {
    const s = await api<AppSettings>('settings.update', { patch: patch as Record<string, unknown> });
    set({ settings: s });
  },
  setSettings(s) {
    set({ settings: s });
  },
  upsertJob(j) {
    set((st) => ({ jobs: { ...st.jobs, [j.id]: j } }));
  },
  toast(t) {
    const id = toastSeq++;
    set((st) => ({ toasts: [...st.toasts.slice(-4), { ...t, id }] }));
    setTimeout(() => get().dismissToast(id), t.kind === 'error' ? 9000 : 4500);
  },
  dismissToast(id) {
    set((st) => ({ toasts: st.toasts.filter((x) => x.id !== id) }));
  },
}));

export const useCurrentProject = () =>
  useApp((s) => s.projects.find((p) => p.id === s.currentProjectId) ?? null);

/** Exibe o erro de forma amigável. */
export function reportError(err: unknown, title = 'Algo deu errado'): void {
  const e = err as { message?: string; hint?: string };
  useApp.getState().toast({ kind: 'error', title, detail: [e.message, e.hint].filter(Boolean).join(' — ') });
}
