import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  Settings as SettingsIcon, Palette, KeyRound, DollarSign, Shield, Film, DatabaseBackup, RefreshCw, Info, ExternalLink, CheckCircle2, XCircle, Trash2, FolderOpen, ShieldCheck, Download, Plus,
} from 'lucide-react';
import type { AppSettings, ProviderStatus, RenderPreset, UpdateState } from '@shared/types';
import type { ProviderDefinition } from '@shared/providers';
import { api, formatBytes, formatDate, onEvent } from '../lib/api';
import { useLoad } from '../lib/hooks';
import { useApp, reportError } from '../store/app';
import { Badge, Button, Card, Field, Input, PageHeader, Select, Spinner, Toggle, cx, NumberField, DraftInput, parseNumberBr } from '../components/ui';
import { TextStyleEditor, CaptionPreview } from '../components/TextStyleEditor';
import { confirmDialog } from '../components/dialogs';
import { useShallow } from 'zustand/react/shallow';

type Tab = 'appearance' | 'providers' | 'costs' | 'privacy' | 'media' | 'backup' | 'updates' | 'about';
const TABS: Array<{ id: Tab; label: string; icon: typeof Palette }> = [
  { id: 'appearance', label: 'Aparência', icon: Palette },
  { id: 'providers', label: 'Provedores e chaves', icon: KeyRound },
  { id: 'costs', label: 'Custos', icon: DollarSign },
  { id: 'privacy', label: 'Privacidade e confirmações', icon: Shield },
  { id: 'media', label: 'Mídia, FFmpeg e editor', icon: Film },
  { id: 'backup', label: 'Backup e restauração', icon: DatabaseBackup },
  { id: 'updates', label: 'Atualizações', icon: RefreshCw },
  { id: 'about', label: 'Sobre', icon: Info },
];

export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'appearance') as Tab;
  const settings = useApp((s) => s.settings);
  if (!settings) return <Spinner />;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader icon={<SettingsIcon className="h-5 w-5" />} title="Configurações" />
      <div className="flex min-h-0 flex-1 gap-5">
        <nav className="w-48 shrink-0 space-y-0.5 xl:w-60">
          {TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => setParams({ tab: t.id })} className={cx('flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm', tab === t.id ? 'bg-elev text-fg' : 'text-muted hover:bg-panel-2 hover:text-fg')}>
              <t.icon className="h-4 w-4" />
              {t.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0 max-w-3xl flex-1 overflow-y-auto pb-8">
          {tab === 'appearance' && <Appearance s={settings} />}
          {tab === 'providers' && <Providers />}
          {tab === 'costs' && <Costs s={settings} />}
          {tab === 'privacy' && <Privacy s={settings} />}
          {tab === 'media' && <Media s={settings} />}
          {tab === 'backup' && <Backup s={settings} />}
          {tab === 'updates' && <Updates s={settings} />}
          {tab === 'about' && <About />}
        </div>
      </div>
    </div>
  );
}

const useUpdate = () => {
  const update = useApp((s) => s.updateSettings);
  return (patch: Record<string, unknown>) => update(patch).catch((e) => reportError(e, 'Não foi possível salvar a configuração'));
};

function Appearance({ s }: { s: AppSettings }) {
  const update = useUpdate();
  return (
    <Card title="Aparência">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Tema">
          <Select value={s.theme} onChange={(e) => update({ theme: e.target.value })}>
            <option value="dark">Escuro</option>
            <option value="light">Claro</option>
            <option value="system">Seguir o sistema</option>
          </Select>
        </Field>
        <Field label="Idioma" hint="Navegação traduzida; algumas telas ainda só em português.">
          <Select value={s.locale} onChange={(e) => update({ locale: e.target.value })}>
            <option value="pt-BR">Português (Brasil)</option>
            <option value="en">English</option>
            <option value="es">Español</option>
          </Select>
        </Field>
        <Field label="Cor de destaque">
          <div className="flex gap-2">
            <input type="color" aria-label="Cor de destaque" value={s.accentColor} onChange={(e) => update({ accentColor: e.target.value })} className="h-9 w-12 rounded border border-line bg-transparent" />
            <DraftInput aria-label="Cor de destaque (hexadecimal)" value={s.accentColor} maxLength={7} validate={(v) => (/^#[0-9a-f]{6}$/i.test(v.trim()) ? null : 'Use o formato #RRGGBB, por exemplo #8B5CF6.')} onCommit={(v) => update({ accentColor: v.trim() })} className="font-mono" />
          </div>
        </Field>
        <Field label="Fonte da interface">
          <Select value={s.fontFamily} onChange={(e) => update({ fontFamily: e.target.value })}>
            {['Inter', 'Segoe UI', 'Arial', 'Verdana', 'Georgia'].map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={`Tamanho do texto (${Math.round(s.fontScale * 100)}%)`}>
          <input type="range" min={0.85} max={1.3} step={0.05} value={s.fontScale} onChange={(e) => update({ fontScale: Number(e.target.value) })} className="accent-[var(--c-accent)]" />
        </Field>
        <div className="flex items-end">
          <Toggle checked={s.reduceMotion} onChange={(v) => update({ reduceMotion: v })} label="Reduzir animações" />
        </div>
      </div>
    </Card>
  );
}

function Providers() {
  const { providers, refreshProviders, appInfo, toast } = useApp(useShallow((s) => ({ providers: s.providers, refreshProviders: s.refreshProviders, appInfo: s.appInfo, toast: s.toast })));
  const defs = appInfo?.providers ?? [];
  return (
    <div className="space-y-3">
      <div className="flex gap-2 rounded-xl border border-ok/30 bg-ok/10 p-3 text-sm">
        <ShieldCheck className="h-5 w-5 shrink-0 text-ok" />
        <span>
          As chaves são criptografadas pelo Windows (DPAPI) e ficam só neste computador. Elas nunca voltam para esta tela, não vão para logs, backups, diagnósticos nem para o Git. O teste de conexão usa apenas listagens (sem
          gerar conteúdo).
        </span>
      </div>
      {defs.map((d) => (
        <ProviderCard key={d.id} def={d} status={providers.find((p) => p.id === d.id)} onChanged={refreshProviders} toast={toast} />
      ))}
    </div>
  );
}

function ProviderCard({ def, status, onChanged, toast }: { def: ProviderDefinition; status?: ProviderStatus; onChanged: () => Promise<void>; toast: ReturnType<typeof useApp.getState>['toast'] }) {
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const configured = status?.configured ?? false;
  const save = async () => {
    setBusy('save');
    try {
      await api('credentials.set', { providerId: def.id, fields });
      setFields({});
      await onChanged();
      toast({ kind: 'success', title: `${def.label}: chave salva com segurança` });
      await test();
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(null);
    }
  };
  const test = async () => {
    setBusy('test');
    try {
      const r = await api<{ ok: boolean; message: string }>('credentials.test', { providerId: def.id });
      toast({ kind: r.ok ? 'success' : 'error', title: `${def.label}: ${r.ok ? 'conectado' : 'falhou'}`, detail: r.message });
      await onChanged();
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    if (!(await confirmDialog({ title: `Remover chave de ${def.label}`, message: 'A chave será apagada deste computador. As funções deste provedor ficarão indisponíveis até você configurar de novo.', danger: true, confirmLabel: 'Remover' }))) return;
    try {
      await api('credentials.remove', { providerId: def.id });
      await onChanged();
    } catch (err) {
      reportError(err);
    }
  };
  const filled = def.fields.every((f) => (fields[f.key] ?? '').trim());
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          {def.label}
          {def.capabilities.map((c) => (
            <Badge key={c}>{{ chat: 'chat', image: 'imagem', tts: 'narração', stt: 'transcrição', video: 'vídeo', publish: 'publicação' }[c]}</Badge>
          ))}
        </span>
      }
      actions={
        configured ? (
          status?.lastTest ? (
            status.lastTest.ok ? (
              <Badge tone="ok">
                <CheckCircle2 className="h-3 w-3" /> conectado
              </Badge>
            ) : (
              <Badge tone="err">
                <XCircle className="h-3 w-3" /> último teste falhou
              </Badge>
            )
          ) : (
            <Badge tone="blue">configurado</Badge>
          )
        ) : (
          <Badge>não configurado</Badge>
        )
      }
    >
      <p className="mb-2 text-sm text-muted">{def.notes}</p>
      <p className="mb-3 text-xs text-faint">Dados enviados: {def.dataSent}</p>
      {status?.lastTest && <p className={cx('mb-3 text-xs', status.lastTest.ok ? 'text-ok' : 'text-err')}>{formatDate(status.lastTest.at)} — {status.lastTest.message}</p>}
      <div className="space-y-2">
        {def.fields.map((f) => (
          <Field key={f.key} label={configured ? `${f.label} (deixe em branco para manter a atual)` : f.label}>
            <Input
              type={f.secret ? 'password' : 'text'}
              autoComplete="off"
              spellCheck={false}
              placeholder={configured ? '•••••••• (salva)' : f.placeholder}
              value={fields[f.key] ?? ''}
              onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })}
            />
          </Field>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" loading={busy === 'save'} disabled={!filled} onClick={save}>
          {configured ? 'Substituir chave' : 'Salvar e testar'}
        </Button>
        {configured && (
          <>
            <Button loading={busy === 'test'} onClick={test}>
              Testar conexão
            </Button>
            <Button variant="ghost" onClick={remove} icon={<Trash2 className="h-4 w-4" />}>
              Remover
            </Button>
          </>
        )}
        <span className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => api('app.openExternal', { url: def.keyUrl }).catch(reportError)} icon={<ExternalLink className="h-3.5 w-3.5" />}>
            Obter chave
          </Button>
          <Button size="sm" variant="ghost" onClick={() => api('app.openExternal', { url: def.docsUrl }).catch(reportError)} icon={<ExternalLink className="h-3.5 w-3.5" />}>
            Documentação
          </Button>
        </span>
      </div>
    </Card>
  );
}

function Costs({ s }: { s: AppSettings }) {
  const update = useUpdate();
  const [key, setKey] = useState('');
  const [inp, setInp] = useState('');
  const [out, setOut] = useState('');
  const entries = Object.entries(s.pricing);
  const i = parseNumberBr(inp);
  const o = parseNumberBr(out);
  const keyOk = /^[a-z0-9_-]+:.+$/i.test(key.trim());
  const priceError = !inp && !out ? null : i == null || o == null || i < 0 || o < 0 ? 'Informe números válidos, por exemplo 3 ou 15,50.' : null;
  const add = () => {
    if (!keyOk || i == null || o == null || i < 0 || o < 0) return;
    void update({ pricing: { ...s.pricing, [key.trim()]: { inputPerMTok: i, outputPerMTok: o } } });
    setKey('');
    setInp('');
    setOut('');
  };
  return (
    <div className="space-y-3">
      <Card title="Preços para estimativa de custo">
        <p className="mb-3 text-sm text-muted">
          O HISTORIEI não inventa preços. Cadastre o valor (US$ por 1 milhão de tokens) do painel do seu provedor para ver estimativas em Logs e no Painel. Sem preço cadastrado, o custo aparece como “não estimado”.
        </p>
        <div className="grid grid-cols-2 items-end gap-2 xl:grid-cols-[1fr_8rem_8rem_auto]">
          <Field label="provedor:modelo">
            <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="anthropic:claude-opus-5-5" aria-invalid={!!key && !keyOk} />
          </Field>
          <Field label="Entrada (US$/MTok)">
            <Input value={inp} onChange={(e) => setInp(e.target.value)} inputMode="decimal" />
          </Field>
          <Field label="Saída (US$/MTok)">
            <Input value={out} onChange={(e) => setOut(e.target.value)} inputMode="decimal" />
          </Field>
          <Button onClick={add} disabled={!keyOk || !inp || !out || !!priceError} icon={<Plus className="h-4 w-4" />}>
            Adicionar
          </Button>
        </div>
        {(priceError || (key && !keyOk)) && <p className="mt-2 text-xs text-err">{priceError ?? 'Use o formato provedor:modelo, por exemplo anthropic:claude-opus-5-5.'}</p>}
        {entries.length > 0 && (
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line text-sm">
            {entries.map(([k, v]) => (
              <li key={k} className="flex items-center gap-3 px-3 py-2">
                <span className="flex-1 font-mono text-xs">{k}</span>
                <span className="text-xs text-muted">
                  entrada US$ {v.inputPerMTok} · saída US$ {v.outputPerMTok}
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Remover"
                  onClick={() => {
                    const next = { ...s.pricing };
                    delete next[k];
                    void update({ pricing: next });
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Privacy({ s }: { s: AppSettings }) {
  const update = useUpdate();
  return (
    <div className="space-y-3">
      <Card title="Confirmações">
        <div className="space-y-3">
          <Toggle checked={s.confirmCostlyActions} onChange={(v) => update({ confirmCostlyActions: v })} label="Pedir confirmação antes de ações que podem gerar custo (imagens, narração, transcrição)" />
          <Toggle checked={s.confirmPublishing} onChange={(v) => update({ confirmPublishing: v })} label="Exigir digitar PUBLICAR antes de enviar posts às redes" />
        </div>
      </Card>
      <Card title="Logs">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Prompts e textos nos logs">
            <Select value={s.logPrompts} onChange={(e) => update({ logPrompts: e.target.value })}>
              <option value="none">Não registrar</option>
              <option value="truncated">Registrar resumido (até 200 caracteres)</option>
              <option value="full">Registrar completo</option>
            </Select>
          </Field>
          <Field label="Manter logs por (dias)">
            <NumberField aria-label="Dias de retenção dos logs" min={7} max={3650} value={s.logRetentionDays} onCommit={(v) => v != null && update({ logRetentionDays: v })} />
          </Field>
        </div>
        <p className="mt-3 text-xs text-faint">Chaves, tokens e cabeçalhos de autenticação são sempre removidos dos logs, qualquer que seja esta opção.</p>
      </Card>
    </div>
  );
}

function Media({ s }: { s: AppSettings }) {
  const update = useUpdate();
  const { data: presets } = useLoad(() => api<RenderPreset[]>('render.presets'), [], [] as RenderPreset[]);
  const pick = async (key: 'ffmpegPath' | 'ffprobePath') => {
    try {
      const [f] = await api<string[]>('app.pickFiles', { title: key === 'ffmpegPath' ? 'Selecione ffmpeg.exe' : 'Selecione ffprobe.exe', kind: 'any', multiple: false });
      if (f) void update({ [key]: f });
    } catch (err) {
      reportError(err);
    }
  };
  return (
    <div className="space-y-3">
      <Card title="FFmpeg">
        <p className="mb-3 text-sm text-muted">Usado para render, duração de mídias e capas. Se o FFmpeg foi incluído no instalador, ele é usado; caso contrário, o app procura no PATH do Windows. Você pode apontar um executável específico.</p>
        {(['ffmpegPath', 'ffprobePath'] as const).map((k) => (
          <Field key={k} label={k === 'ffmpegPath' ? 'Caminho do ffmpeg (opcional)' : 'Caminho do ffprobe (opcional)'} className="mb-2">
            <div className="flex gap-2">
              <DraftInput aria-label={k === 'ffmpegPath' ? 'Caminho do ffmpeg' : 'Caminho do ffprobe'} value={s[k]} onCommit={(v) => update({ [k]: v.trim() })} placeholder="Automático" className="font-mono text-xs" />
              <Button onClick={() => pick(k)} icon={<FolderOpen className="h-4 w-4" />}>
                Procurar
              </Button>
            </div>
          </Field>
        ))}
      </Card>
      <Card title="Velocidade do render">
        <p className="mb-3 text-sm text-muted">
          Codificar o vídeo pela placa de vídeo (GPU) libera o processador e costuma deixar o render 2 a 4 vezes mais rápido. Em “Automático”, o HISTORIEI testa a GPU e volta para a CPU se ela falhar. Veja o que foi detectado em Saúde do sistema.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Codificador de vídeo">
            <Select value={s.render.encoder} onChange={(e) => update({ render: { ...s.render, encoder: e.target.value as AppSettings['render']['encoder'] } })}>
              <option value="auto">Automático (GPU quando disponível)</option>
              <option value="nvenc">NVIDIA (NVENC)</option>
              <option value="qsv">Intel (Quick Sync)</option>
              <option value="amf">AMD (AMF)</option>
              <option value="cpu">Somente CPU</option>
            </Select>
          </Field>
          <Field label="Velocidade na CPU (sem GPU)">
            <Select value={s.render.cpuPreset} onChange={(e) => update({ render: { ...s.render, cpuPreset: e.target.value as AppSettings['render']['cpuPreset'] } })}>
              <option value="medium">Qualidade máxima (mais lento)</option>
              <option value="fast">Equilibrado</option>
              <option value="veryfast">Rápido (cerca de 2× mais rápido)</option>
            </Select>
          </Field>
        </div>
      </Card>
      <Card title="Fila e editor">
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Tarefas simultâneas">
            <Select value={s.maxConcurrentJobs} onChange={(e) => update({ maxConcurrentJobs: Number(e.target.value) })}>
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Formato padrão do editor">
            <Select value={s.editor.defaultPreset} onChange={(e) => update({ editor: { ...s.editor, defaultPreset: e.target.value } })}>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Salvamento automático (s)">
            <NumberField aria-label="Salvamento automático em segundos" min={5} max={600} value={s.editor.autosaveSeconds} onCommit={(v) => v != null && update({ editor: { ...s.editor, autosaveSeconds: v } })} />
          </Field>
        </div>
      </Card>
      <Card title="Estilo de texto padrão (quando a composição não tem estilo visual)">
        <div className="flex gap-4">
          <CaptionPreview style={s.editor.defaultTextStyle} text="Isso mudou *tudo* em 1947" className="w-32 shrink-0" />
          <div className="flex-1">
            <TextStyleEditor value={s.editor.defaultTextStyle} onChange={(v) => update({ editor: { ...s.editor, defaultTextStyle: v } })} />
          </div>
        </div>
      </Card>
    </div>
  );
}

interface BackupInfo {
  dir: string;
  manifestPath: string;
  createdAt: string;
  appVersion: string;
  schemaVersion: number;
  includesMedia: boolean;
  automatic: boolean;
  sizeBytes: number;
}

function Backup({ s }: { s: AppSettings }) {
  const update = useUpdate();
  const toast = useApp((x) => x.toast);
  const { data: backups, loading, reload } = useLoad(() => api<BackupInfo[]>('backup.list'), [], [] as BackupInfo[]);
  const [busy, setBusy] = useState<string | null>(null);

  const create = async (includeMedia: boolean) => {
    setBusy('create');
    try {
      const b = await api<BackupInfo>('backup.create', { includeMedia });
      toast({ kind: 'success', title: 'Backup criado', detail: `${b.dir} (${formatBytes(b.sizeBytes)})` });
      void reload();
    } catch (err) {
      reportError(err, 'Falha no backup');
    } finally {
      setBusy(null);
    }
  };
  const verify = async (file: string) => {
    setBusy(file);
    try {
      const r = await api<{ ok: boolean; problems: string[]; compatible: boolean }>('backup.verify', { file });
      toast({ kind: r.ok ? 'success' : 'error', title: r.ok ? 'Backup íntegro' : 'Problemas no backup', detail: r.ok ? (r.compatible ? 'Compatível com esta versão.' : '') : r.problems.join('\n') });
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(null);
    }
  };
  const restore = async (file?: string) => {
    const target = file ?? (await api<string | null>('backup.pickFile').catch(() => null));
    if (!target) return;
    const v = await api<{ ok: boolean; problems: string[]; compatible: boolean }>('backup.verify', { file: target }).catch((e) => {
      reportError(e);
      return null;
    });
    if (!v) return;
    if (!v.ok || !v.compatible) {
      toast({ kind: 'error', title: 'Este backup não pode ser restaurado', detail: v.problems.join('\n') });
      return;
    }
    const ok = await confirmDialog({
      title: 'Restaurar backup',
      message: 'Os dados atuais serão substituídos pelos do backup. Antes disso, uma cópia de segurança do estado atual é criada automaticamente. O aplicativo será reiniciado.',
      danger: true,
      confirmLabel: 'Restaurar e reiniciar',
      typeToConfirm: 'RESTAURAR',
    });
    if (!ok) return;
    try {
      await api('backup.restore', { file: target, confirm: true });
    } catch (err) {
      reportError(err, 'Falha na restauração');
    }
  };

  return (
    <div className="space-y-3">
      <Card title="Backup automático">
        <div className="space-y-3">
          <Toggle checked={s.backup.autoEnabled} onChange={(v) => update({ backup: { ...s.backup, autoEnabled: v } })} label="Fazer backup automaticamente" />
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="A cada (horas)">
              <NumberField aria-label="Intervalo do backup em horas" min={1} max={720} value={s.backup.intervalHours} onCommit={(v) => v != null && update({ backup: { ...s.backup, intervalHours: v } })} />
            </Field>
            <Field label="Manter os últimos">
              <NumberField aria-label="Quantidade de backups mantidos" min={1} max={200} value={s.backup.retention} onCommit={(v) => v != null && update({ backup: { ...s.backup, retention: v } })} />
            </Field>
            <div className="flex items-end pb-2">
              <Toggle checked={s.backup.includeMedia} onChange={(v) => update({ backup: { ...s.backup, includeMedia: v } })} label="Incluir mídias" />
            </div>
          </div>
          <Field label="Pasta dos backups (vazio = pasta de dados do app)">
            <div className="flex gap-2">
              <Input value={s.backup.directory} readOnly placeholder="Padrão" className="font-mono text-xs" />
              <Button
                onClick={async () => {
                  const d = await api<string | null>('app.pickDirectory', { title: 'Pasta para backups' }).catch(() => null);
                  if (d) void update({ backup: { ...s.backup, directory: d } });
                }}
                icon={<FolderOpen className="h-4 w-4" />}
              >
                Escolher
              </Button>
              {s.backup.directory && <Button variant="ghost" onClick={() => update({ backup: { ...s.backup, directory: '' } })}>Padrão</Button>}
            </div>
          </Field>
          <p className="text-xs text-faint">Backups nunca incluem as chaves de API. Ao restaurar em outro computador, configure as chaves de novo.</p>
        </div>
      </Card>
      <Card
        title="Backups"
        actions={
          <>
            <Button size="sm" onClick={() => restore()} icon={<FolderOpen className="h-3.5 w-3.5" />}>
              Restaurar de arquivo…
            </Button>
            <Button size="sm" onClick={() => create(true)} loading={busy === 'create'}>
              Backup completo
            </Button>
            <Button size="sm" variant="primary" onClick={() => create(false)} loading={busy === 'create'}>
              Backup agora
            </Button>
          </>
        }
      >
        {loading ? (
          <Spinner />
        ) : backups.length === 0 ? (
          <p className="text-sm text-muted">Nenhum backup ainda.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {backups.map((b) => (
              <li key={b.dir} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <div>{formatDate(b.createdAt)}</div>
                  <div className="text-xs text-faint">
                    v{b.appVersion} · esquema {b.schemaVersion} · {formatBytes(b.sizeBytes)} {b.includesMedia ? '· com mídias' : ''} {b.automatic ? '· automático' : ''}
                  </div>
                </div>
                <Button size="sm" variant="ghost" loading={busy === b.manifestPath} onClick={() => verify(b.manifestPath)}>
                  Verificar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => restore(b.manifestPath)}>
                  Restaurar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Updates({ s }: { s: AppSettings }) {
  const update = useUpdate();
  const [state, setState] = useState<UpdateState | null>(null);
  useEffect(() => {
    api<UpdateState>('updates.state').then(setState).catch(reportError);
    return onEvent<UpdateState>('update:state', setState);
  }, []);
  const call = (ch: 'updates.check' | 'updates.download') => api<UpdateState>(ch).then(setState).catch(reportError);
  return (
    <div className="space-y-3">
      <Card title="Atualizações">
        {state && (
          <div className="mb-3 rounded-lg bg-panel-2 p-3 text-sm">
            <div>
              Versão instalada: <strong>{state.currentVersion}</strong>
              {state.availableVersion && (
                <>
                  {' '}
                  · disponível: <strong className="text-accent">{state.availableVersion}</strong>
                </>
              )}
            </div>
            <div className="text-muted">{state.message}</div>
            {state.progress != null && state.status === 'downloading' && <div className="mt-1 text-xs">{Math.round(state.progress)}%</div>}
          </div>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Canal" hint="Estável é recomendado. Beta e Desenvolvimento recebem versões de teste.">
            <Select value={s.updates.channel} onChange={(e) => update({ updates: { ...s.updates, channel: e.target.value } })}>
              <option value="stable">Estável</option>
              <option value="beta">Beta</option>
              <option value="development">Desenvolvimento</option>
            </Select>
          </Field>
          <div className="space-y-2 pt-5">
            <Toggle checked={s.updates.autoCheck} onChange={(v) => update({ updates: { ...s.updates, autoCheck: v } })} label="Verificar ao abrir" />
            <Toggle checked={s.updates.autoDownload} onChange={(v) => update({ updates: { ...s.updates, autoDownload: v } })} label="Baixar automaticamente" />
          </div>
        </div>
        <div className="mt-3 flex gap-2">
          <Button onClick={() => call('updates.check')} disabled={state?.status === 'disabled' || state?.status === 'checking'} icon={<RefreshCw className="h-4 w-4" />}>
            Verificar agora
          </Button>
          {state?.status === 'available' && (
            <Button onClick={() => call('updates.download')} icon={<Download className="h-4 w-4" />}>
              Baixar
            </Button>
          )}
          {state?.status === 'downloaded' && (
            <Button
              variant="primary"
              onClick={async () => {
                if (await confirmDialog({ title: 'Instalar atualização', message: 'Um backup é feito antes, o app fecha, instala e reabre. Seus dados são preservados.', confirmLabel: 'Instalar e reiniciar' })) api('updates.install').catch(reportError);
              }}
            >
              Instalar e reiniciar
            </Button>
          )}
        </div>
        {state?.releaseNotes && <pre className="mt-3 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg bg-panel-2 p-3 text-xs">{state.releaseNotes}</pre>}
      </Card>
    </div>
  );
}

function About() {
  const info = useApp((s) => s.appInfo);
  return (
    <Card title="Sobre o HISTORIEI">
      <div className="space-y-2 text-sm">
        <p className="text-lg font-bold tracking-[0.18em]">HISTORIEI</p>
        <p className="text-muted">Sua imaginação. Sua história.</p>
        <p>Versão {info?.version}</p>
        <p className="break-all text-xs text-muted">Dados: {info?.dataDir}</p>
        <div className="flex gap-2 pt-2">
          <Button onClick={() => api('app.revealDataDir').catch(reportError)} icon={<FolderOpen className="h-4 w-4" />}>
            Abrir pasta de dados
          </Button>
        </div>
      </div>
    </Card>
  );
}
