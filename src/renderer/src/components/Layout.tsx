import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router';
import {
  LayoutDashboard, MessageSquare, BookOpen, Users, Palette, Image, AudioLines, Captions, Clapperboard, FolderKanban,
  Send, Film, Library, ListChecks, ScrollText, Activity, Settings, HelpCircle, Search, CheckCircle2, AlertTriangle, Info, XCircle, X, Loader2,
} from 'lucide-react';
import { useApp } from '../store/app';
import { useT, type TKey } from '../i18n';
import { Button, Input, Modal, KeyHint, Select, cx } from './ui';
import { api } from '../lib/api';
import type { SearchHitType } from './search-types';
import { useShallow } from 'zustand/react/shallow';

const NAV: Array<{ group: TKey; items: Array<{ to: string; key: TKey; icon: ReactNode; shortcut?: string }> }> = [
  {
    group: 'group.create',
    items: [
      { to: '/', key: 'nav.dashboard', icon: <LayoutDashboard className="h-4 w-4" />, shortcut: '1' },
      { to: '/chat', key: 'nav.chat', icon: <MessageSquare className="h-4 w-4" />, shortcut: '2' },
      { to: '/stories', key: 'nav.stories', icon: <BookOpen className="h-4 w-4" />, shortcut: '3' },
      { to: '/characters', key: 'nav.characters', icon: <Users className="h-4 w-4" />, shortcut: '4' },
      { to: '/styles', key: 'nav.styles', icon: <Palette className="h-4 w-4" /> },
      { to: '/references', key: 'nav.references', icon: <Film className="h-4 w-4" /> },
      { to: '/skills', key: 'nav.skills', icon: <Library className="h-4 w-4" /> },
    ],
  },
  {
    group: 'group.produce',
    items: [
      { to: '/images', key: 'nav.images', icon: <Image className="h-4 w-4" />, shortcut: '5' },
      { to: '/audio', key: 'nav.audio', icon: <AudioLines className="h-4 w-4" />, shortcut: '6' },
      { to: '/subtitles', key: 'nav.subtitles', icon: <Captions className="h-4 w-4" />, shortcut: '7' },
      { to: '/editor', key: 'nav.editor', icon: <Clapperboard className="h-4 w-4" />, shortcut: '8' },
      { to: '/publish', key: 'nav.publish', icon: <Send className="h-4 w-4" />, shortcut: '9' },
    ],
  },
  {
    group: 'group.manage',
    items: [
      { to: '/library', key: 'nav.library', icon: <FolderKanban className="h-4 w-4" /> },
      { to: '/jobs', key: 'nav.jobs', icon: <ListChecks className="h-4 w-4" /> },
      { to: '/logs', key: 'nav.logs', icon: <ScrollText className="h-4 w-4" /> },
      { to: '/health', key: 'nav.health', icon: <Activity className="h-4 w-4" /> },
      { to: '/settings', key: 'nav.settings', icon: <Settings className="h-4 w-4" /> },
      { to: '/help', key: 'nav.help', icon: <HelpCircle className="h-4 w-4" /> },
    ],
  },
];

function Logo() {
  return (
    <div className="flex items-center gap-2.5 px-2">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-accent to-blue text-sm font-black text-white shadow-lg shadow-accent/30">H</div>
      <div className="leading-tight">
        <div className="text-sm font-bold tracking-[0.18em]">HISTORIEI</div>
        <div className="text-[10px] text-faint">Sua imaginação. Sua história.</div>
      </div>
    </div>
  );
}

function ProjectSwitcher() {
  const { projects, currentProjectId, setCurrentProject } = useApp(useShallow((s) => ({ projects: s.projects, currentProjectId: s.currentProjectId, setCurrentProject: s.setCurrentProject })));
  const nav = useNavigate();
  return (
    <div className="flex items-center gap-2">
      <Select
        aria-label="Projeto atual"
        value={currentProjectId ?? ''}
        onChange={(e) => (e.target.value === '__new' ? nav('/library?new=1') : setCurrentProject(e.target.value))}
        className="w-60"
      >
        {!projects.length && <option value="">Nenhum projeto</option>}
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
        <option value="__new">+ Novo projeto…</option>
      </Select>
    </div>
  );
}

function JobsIndicator() {
  const jobs = useApp((s) => s.jobs);
  const active = useMemo(() => Object.values(jobs).filter((j) => j.status === 'running' || j.status === 'queued'), [jobs]);
  const nav = useNavigate();
  if (!active.length) return null;
  return (
    <button onClick={() => nav('/jobs')} className="flex items-center gap-2 rounded-lg bg-accent-soft px-3 py-1.5 text-xs text-accent">
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
      {active.length} tarefa{active.length > 1 ? 's' : ''} em andamento
    </button>
  );
}

function Toasts() {
  const { toasts, dismissToast } = useApp(useShallow((s) => ({ toasts: s.toasts, dismissToast: s.dismissToast })));
  const icon = { success: <CheckCircle2 className="h-4 w-4 text-ok" />, error: <XCircle className="h-4 w-4 text-err" />, warn: <AlertTriangle className="h-4 w-4 text-warn" />, info: <Info className="h-4 w-4 text-blue" /> };
  return (
    <div className="pointer-events-none fixed right-4 top-16 z-[60] flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2 [&>*]:pointer-events-auto" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="animate-in flex gap-3 rounded-xl border border-line bg-panel p-3 shadow-xl">
          <div className="mt-0.5">{icon[t.kind]}</div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">{t.title}</div>
            {t.detail && <div className="mt-0.5 text-xs break-words text-muted">{t.detail}</div>}
          </div>
          <button aria-label="Fechar aviso" onClick={() => dismissToast(t.id)} className="text-faint hover:text-fg">
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

interface Hit {
  type: SearchHitType;
  id: string;
  parentId?: string | null;
  projectId: string | null;
  title: string;
  snippet: string;
}

const HIT_ROUTE: Record<SearchHitType, (h: Hit) => string> = {
  project: () => '/library',
  story: (h) => `/stories?id=${h.id}`,
  scene: (h) => (h.parentId ? `/stories?id=${h.parentId}&scene=${h.id}` : '/stories'),
  character: (h) => `/characters?id=${h.id}`,
  world: (h) => `/characters?tab=world&id=${h.id}`,
  asset: () => '/library?tab=media',
  conversation: (h) => `/chat?id=${h.id}`,
};
const HIT_LABEL: Record<SearchHitType, string> = { project: 'Projeto', story: 'História', scene: 'Cena', character: 'Personagem', world: 'Universo', asset: 'Mídia', conversation: 'Conversa' };

function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cursor, setCursor] = useState(0);
  const nav = useNavigate();
  const setProject = useApp((s) => s.setCurrentProject);
  useEffect(() => {
    setCursor(0);
    if (!q.trim()) {
      setHits([]);
      setSearching(false);
      setError(null);
      return;
    }
    let stale = false;
    setSearching(true);
    const t = setTimeout(() => {
      api<Hit[]>('search.global', { q })
        .then((h) => {
          if (stale) return;
          setHits(h);
          setError(null);
        })
        .catch((err) => {
          if (stale) return;
          setHits([]);
          setError((err as Error).message);
        })
        .finally(() => !stale && setSearching(false));
    }, 180);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q]);
  const openHit = (h: Hit) => {
    if (h.projectId) setProject(h.projectId);
    nav(HIT_ROUTE[h.type](h));
    onClose();
    setQ('');
  };
  return (
    <Modal open={open} onClose={onClose} title="Busca global" width="max-w-2xl">
      <Input
        autoFocus
        aria-label="Buscar"
        placeholder="Buscar em projetos, histórias, cenas, personagens, mídias e conversas…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setCursor((c) => Math.min(hits.length - 1, c + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setCursor((c) => Math.max(0, c - 1));
          } else if (e.key === 'Enter' && hits[cursor]) {
            e.preventDefault();
            openHit(hits[cursor]!);
          }
        }}
      />
      <div className="mt-3 max-h-96 space-y-1 overflow-y-auto" role="listbox" aria-label="Resultados">
        {q.trim() && searching && !hits.length && <div className="py-6 text-center text-sm text-muted">Buscando…</div>}
        {q.trim() && !searching && error && <div className="py-6 text-center text-sm text-err">Não foi possível buscar: {error}</div>}
        {q.trim() && !searching && !error && !hits.length && <div className="py-6 text-center text-sm text-muted">Nada encontrado para “{q.trim()}”.</div>}
        {hits.map((h, i) => (
          <button
            key={`${h.type}-${h.id}`}
            type="button"
            role="option"
            aria-selected={i === cursor}
            className={cx('w-full rounded-lg px-3 py-2 text-left hover:bg-elev', i === cursor && 'bg-elev')}
            onMouseEnter={() => setCursor(i)}
            onClick={() => openHit(h)}
          >
            <div className="flex items-center gap-2 text-sm">
              <span className="rounded bg-elev px-1.5 text-[10px] text-muted uppercase">{HIT_LABEL[h.type]}</span>
              <span className="font-medium">{h.title}</span>
            </div>
            {h.snippet && <div className="mt-0.5 truncate text-xs text-muted">{h.snippet}</div>}
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const t = useT();
  const nav = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      // Alt+número navega só fora de campos de texto (no Windows, Alt+teclado numérico digita acentos).
      if (e.altKey && !e.ctrlKey && !typing && /^Digit[1-9]$/.test(e.code)) {
        const item = NAV.flatMap((g) => g.items).find((i) => i.shortcut === e.code.slice(5));
        if (item) {
          e.preventDefault();
          nav(item.to);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav]);
  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-panel">
        <div className="py-4">
          <Logo />
        </div>
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4" aria-label="Navegação principal">
          {NAV.map((g) => (
            <div key={g.group}>
              <div className="mb-1.5 px-2 text-[10px] font-semibold tracking-wider text-faint uppercase">{t(g.group)}</div>
              <ul className="space-y-0.5">
                {g.items.map((it) => (
                  <li key={it.to}>
                    <NavLink
                      to={it.to}
                      end={it.to === '/'}
                      className={({ isActive }) =>
                        cx('flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm transition-colors', isActive ? 'bg-accent-soft font-medium text-fg' : 'text-muted hover:bg-elev hover:text-fg')
                      }
                      title={it.shortcut ? `Alt+${it.shortcut}` : undefined}
                    >
                      <span className="text-current opacity-90">{it.icon}</span>
                      {t(it.key)}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-panel/60 px-5 backdrop-blur">
          <ProjectSwitcher />
          <div className="flex items-center gap-3">
            <JobsIndicator />
            <Button variant="outline" size="sm" icon={<Search className="h-3.5 w-3.5" />} onClick={() => setSearchOpen(true)}>
              {t('common.search')} <KeyHint>Ctrl K</KeyHint>
            </Button>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</main>
      </div>
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <Toasts />
    </div>
  );
}
