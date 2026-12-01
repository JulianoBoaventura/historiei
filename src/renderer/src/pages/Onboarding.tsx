import { useShallow } from 'zustand/react/shallow';
import { useState } from 'react';
import { Sparkles, KeyRound, FolderPlus, ShieldCheck, ArrowRight, Check } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { AspectRatio } from '@shared/types';
import { ASPECT_RATIOS } from '@shared/types';
import { useApp, reportError } from '../store/app';
import { api } from '../lib/api';
import { Button, Field, Input, Select, cx } from '../components/ui';
import type { Project } from '@shared/types';

const ACCENTS = ['#8B5CF6', '#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#EC4899', '#14B8A6'];

/** Primeiro uso: aparência, privacidade/custos e primeiro projeto. Nenhuma chave é exigida para começar. */
export function Onboarding() {
  const { settings, updateSettings, refreshProjects, setCurrentProject, appInfo } = useApp(useShallow((s) => ({ settings: s.settings, updateSettings: s.updateSettings, refreshProjects: s.refreshProjects, setCurrentProject: s.setCurrentProject, appInfo: s.appInfo })));
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [aspect, setAspect] = useState<AspectRatio>('9:16');
  const [busy, setBusy] = useState(false);
  if (!settings) return null;

  const finish = async (createProject: boolean) => {
    setBusy(true);
    try {
      if (createProject && name.trim()) {
        const p = await api<Project>('projects.create', { name: name.trim(), aspectRatio: aspect });
        await refreshProjects();
        setCurrentProject(p.id);
      }
      await updateSettings({ onboardingCompleted: true });
      nav(createProject ? '/stories' : '/');
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(false);
    }
  };

  const steps = [
    {
      icon: <Sparkles className="h-6 w-6" />,
      title: 'Bem-vindo ao HISTORIEI',
      body: (
        <div className="space-y-4 text-sm text-muted">
          <p>Um estúdio para transformar ideias em histórias, roteiros, imagens, narrações, legendas e vídeos — e publicá-los quando você decidir.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Tema">
              <Select value={settings.theme} onChange={(e) => updateSettings({ theme: e.target.value }).catch(reportError)}>
                <option value="dark">Escuro</option>
                <option value="light">Claro</option>
                <option value="system">Seguir o sistema</option>
              </Select>
            </Field>
            <Field label="Idioma da interface">
              <Select value={settings.locale} onChange={(e) => updateSettings({ locale: e.target.value }).catch(reportError)}>
                <option value="pt-BR">Português (Brasil)</option>
                <option value="en">English</option>
                <option value="es">Español</option>
              </Select>
            </Field>
            <Field label="Cor de destaque">
              <div className="flex h-9 items-center gap-1.5">
                {ACCENTS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Cor ${c}`}
                    onClick={() => updateSettings({ accentColor: c }).catch(reportError)}
                    className={cx('h-6 w-6 rounded-full ring-offset-2 ring-offset-panel', settings.accentColor === c && 'ring-2 ring-fg')}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </Field>
          </div>
        </div>
      ),
    },
    {
      icon: <ShieldCheck className="h-6 w-6" />,
      title: 'Privacidade, custos e chaves',
      body: (
        <div className="space-y-3 text-sm text-muted">
          <p>
            Suas chaves de API ficam guardadas com a criptografia do Windows (DPAPI), nunca em texto puro, nos logs ou em backups. O HISTORIEI nunca simula respostas: sem chave configurada, a
            função mostra o que falta.
          </p>
          <ul className="space-y-2">
            {[
              'Ações que podem gerar custo pedem sua confirmação antes (configurável).',
              'Nada é publicado em redes sociais sem você revisar e confirmar.',
              'Os dados ficam no seu computador, em: ' + (appInfo?.dataDir ?? '—'),
            ].map((t) => (
              <li key={t} className="flex gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
                <span className="break-all">{t}</span>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2 rounded-lg border border-line bg-panel-2 p-3">
            <KeyRound className="h-4 w-4 text-accent" />
            <span className="flex-1">Você pode configurar provedores (Claude, OpenAI, Gemini, OpenRouter, ElevenLabs, Zernio) agora ou depois.</span>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await updateSettings({ onboardingCompleted: true }).catch(reportError);
                nav('/settings?tab=providers');
              }}
            >
              Configurar agora
            </Button>
          </div>
        </div>
      ),
    },
    {
      icon: <FolderPlus className="h-6 w-6" />,
      title: 'Seu primeiro projeto',
      body: (
        <div className="space-y-3">
          <Field label="Nome do projeto">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Histórias reais que ninguém conta" maxLength={200} autoFocus />
          </Field>
          <Field label="Formato principal" hint="Pode ser alterado depois. 9:16 é o formato de TikTok, Reels e Shorts.">
            <Select value={aspect} onChange={(e) => setAspect(e.target.value as AspectRatio)}>
              {ASPECT_RATIOS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      ),
    },
  ];
  const s = steps[step]!;
  const last = step === steps.length - 1;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-bg/95 p-6 backdrop-blur">
      <div className="animate-in w-full max-w-2xl rounded-2xl border border-line bg-panel p-8 shadow-2xl" role="dialog" aria-modal="true" aria-label="Boas-vindas">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">{s.icon}</div>
          <div>
            <div className="text-xs text-faint">
              Passo {step + 1} de {steps.length}
            </div>
            <h1 className="text-xl font-semibold">{s.title}</h1>
          </div>
        </div>
        {s.body}
        <div className="mt-8 flex items-center justify-between">
          <div className="flex gap-1.5">
            {steps.map((_, i) => (
              <span key={i} className={cx('h-1.5 rounded-full transition-all', i === step ? 'w-6 bg-accent' : 'w-1.5 bg-line')} />
            ))}
          </div>
          <div className="flex gap-2">
            {step > 0 && <Button onClick={() => setStep(step - 1)}>Voltar</Button>}
            {last ? (
              <>
                <Button variant="ghost" onClick={() => finish(false)} disabled={busy}>
                  Pular
                </Button>
                <Button variant="primary" loading={busy} disabled={!name.trim()} onClick={() => finish(true)} icon={<Check className="h-4 w-4" />}>
                  Criar e começar
                </Button>
              </>
            ) : (
              <Button variant="primary" onClick={() => setStep(step + 1)} icon={<ArrowRight className="h-4 w-4" />}>
                Continuar
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
