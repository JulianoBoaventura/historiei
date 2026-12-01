import { useEffect, useState } from 'react';
import { HashRouter, Route, Routes } from 'react-router';
import type { AppSettings, Job } from '@shared/types';
import { useApp } from './store/app';
import { onEvent } from './lib/api';
import { Layout } from './components/Layout';
import { DialogHost } from './components/dialogs';
import { Spinner } from './components/ui';
import { Onboarding } from './pages/Onboarding';
import { DashboardPage } from './pages/Dashboard';
import { ChatPage } from './pages/Chat';
import { StoriesPage } from './pages/Stories';
import { CharactersPage } from './pages/Characters';
import { StylesPage } from './pages/Styles';
import { ReferencesPage } from './pages/References';
import { SkillsPage } from './pages/Skills';
import { ImagesPage } from './pages/Images';
import { AudioPage } from './pages/Audio';
import { SubtitlesPage } from './pages/Subtitles';
import { EditorPage } from './pages/Editor';
import { LibraryPage } from './pages/Library';
import { PublishPage } from './pages/Publish';
import { JobsPage } from './pages/Jobs';
import { LogsPage } from './pages/Logs';
import { HealthPage } from './pages/Health';
import { SettingsPage } from './pages/Settings';
import { HelpPage } from './pages/Help';
import { useShallow } from 'zustand/react/shallow';

function useThemeSync(settings: AppSettings | null) {
  useEffect(() => {
    if (!settings) return;
    const root = document.documentElement;
    const apply = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      root.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    root.style.setProperty('--c-accent', settings.accentColor);
    root.style.setProperty('--c-accent-soft', `${settings.accentColor}29`);
    root.style.setProperty('--font-scale', String(settings.fontScale));
    root.style.setProperty('--app-font', settings.fontFamily === 'Inter' ? "'Inter Variable'" : `'${settings.fontFamily}'`);
    root.dataset.reduceMotion = String(settings.reduceMotion);
    root.lang = settings.locale;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings]);
}

export function App() {
  const { ready, init, settings, upsertJob, setSettings, toast } = useApp(useShallow((s) => ({ ready: s.ready, init: s.init, settings: s.settings, upsertJob: s.upsertJob, setSettings: s.setSettings, toast: s.toast })));
  const [error, setError] = useState<string | null>(null);
  useThemeSync(settings);
  useEffect(() => {
    init().catch((e: Error) => setError(e.message));
    const offs = [
      onEvent<Job>('job:update', (j) => {
        const prev = useApp.getState().jobs[j.id];
        upsertJob(j);
        if (prev?.status !== j.status) {
          if (j.status === 'succeeded') toast({ kind: 'success', title: 'Tarefa concluída', detail: j.title });
          if (j.status === 'failed') toast({ kind: 'error', title: 'Tarefa falhou', detail: `${j.title} — ${j.error ?? ''}` });
        }
      }),
      onEvent<AppSettings>('settings:changed', setSettings),
    ];
    return () => offs.forEach((o) => o());
  }, [init, upsertJob, setSettings, toast]);

  if (error)
    return (
      <div className="flex h-full items-center justify-center p-8 text-center">
        <div>
          <h1 className="text-lg font-semibold">Não foi possível iniciar a interface</h1>
          <p className="mt-2 text-sm text-muted">{error}</p>
        </div>
      </div>
    );
  if (!ready)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner label="Abrindo o estúdio…" />
      </div>
    );
  return (
    <HashRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/stories" element={<StoriesPage />} />
          <Route path="/characters" element={<CharactersPage />} />
          <Route path="/styles" element={<StylesPage />} />
          <Route path="/references" element={<ReferencesPage />} />
          <Route path="/skills" element={<SkillsPage />} />
          <Route path="/images" element={<ImagesPage />} />
          <Route path="/audio" element={<AudioPage />} />
          <Route path="/subtitles" element={<SubtitlesPage />} />
          <Route path="/editor" element={<EditorPage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/publish" element={<PublishPage />} />
          <Route path="/jobs" element={<JobsPage />} />
          <Route path="/logs" element={<LogsPage />} />
          <Route path="/health" element={<HealthPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/help" element={<HelpPage />} />
        </Routes>
      </Layout>
      <DialogHost />
      {settings && !settings.onboardingCompleted && <Onboarding />}
    </HashRouter>
  );
}
