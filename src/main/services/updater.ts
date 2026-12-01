import { app } from 'electron';
import electronUpdater, { type UpdateInfo, type ProgressInfo } from 'electron-updater';
import type { UpdateState } from '@shared/types';
import { bus } from '../core/events';
import { log } from '../core/logger';
import { getSettings } from './settings';
import { createBackup } from './backup';

const { autoUpdater } = electronUpdater;

/**
 * Atualização automática via electron-updater + GitHub Releases.
 * - Integridade: o electron-updater valida o SHA-512 publicado em latest.yml.
 * - Autenticidade: com certificado de assinatura configurado, valida a assinatura do instalador (Windows).
 * - Antes de instalar, um backup completo do banco é criado.
 * - Dados do usuário ficam em %APPDATA%/HISTORIEI e não são tocados pelo instalador.
 */
let state: UpdateState = {
  status: 'idle',
  currentVersion: '0.0.0',
  availableVersion: null,
  progress: null,
  message: '',
  releaseNotes: null,
};

function set(patch: Partial<UpdateState>): void {
  state = { ...state, ...patch };
  bus.emitToRenderer('update:state', state);
}

export function getUpdateState(): UpdateState {
  return state;
}

function notes(info: UpdateInfo): string | null {
  if (!info.releaseNotes) return null;
  if (typeof info.releaseNotes === 'string') return info.releaseNotes.replace(/<[^>]+>/g, '');
  return info.releaseNotes.map((n) => `${n.version}: ${(n.note ?? '').replace(/<[^>]+>/g, '')}`).join('\n');
}

/** Erros do electron-updater que só significam "ainda não há versão publicada". */
const NOTHING_PUBLISHED = new Set(['ERR_UPDATER_NO_PUBLISHED_VERSIONS', 'ERR_UPDATER_LATEST_VERSION_NOT_FOUND', 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND']);

function nothingPublished(err: unknown): boolean {
  return NOTHING_PUBLISHED.has((err as { code?: string } | null)?.code ?? '');
}

export function initUpdater(): void {
  state.currentVersion = app.getVersion();
  if (!app.isPackaged) {
    set({ status: 'disabled', message: 'Atualizações automáticas funcionam apenas na versão instalada.' });
    return;
  }
  applyChannel();
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on('checking-for-update', () => set({ status: 'checking', message: 'Verificando atualizações…' }));
  autoUpdater.on('update-available', (info) => {
    set({ status: 'available', availableVersion: info.version, releaseNotes: notes(info), message: `Versão ${info.version} disponível.` });
    log({ category: 'update', action: 'update.available', status: 'info', message: `Atualização disponível: ${info.version}` });
    if (getSettings().updates.autoDownload) void downloadUpdate();
  });
  autoUpdater.on('update-not-available', () => set({ status: 'not-available', message: 'Você está na versão mais recente.' }));
  autoUpdater.on('download-progress', (p: ProgressInfo) => set({ status: 'downloading', progress: p.percent / 100, message: `Baixando ${Math.round(p.percent)}%` }));
  autoUpdater.on('update-downloaded', (info) => {
    set({ status: 'downloaded', progress: 1, message: `Versão ${info.version} pronta para instalar. Reinicie para aplicar.` });
    log({ category: 'update', action: 'update.downloaded', status: 'ok', message: `Atualização ${info.version} baixada e verificada.` });
  });
  autoUpdater.on('error', (err) => {
    if (nothingPublished(err)) {
      set({ status: 'not-available', message: 'Você está na versão mais recente (nenhuma versão nova publicada ainda).' });
      return;
    }
    set({ status: 'error', message: `Falha na atualização: ${err?.message ?? err}` });
    log({ level: 'error', category: 'update', action: 'update.error', status: 'error', message: `Erro no atualizador: ${err?.message ?? err}` });
  });
  if (getSettings().updates.autoCheck) setTimeout(() => void checkForUpdates(), 15_000);
}

export function applyChannel(): void {
  const ch = getSettings().updates.channel;
  autoUpdater.allowPrerelease = ch !== 'stable';
  autoUpdater.channel = ch === 'stable' ? 'latest' : ch === 'beta' ? 'beta' : 'alpha';
  autoUpdater.allowDowngrade = false;
}

export async function checkForUpdates(): Promise<UpdateState> {
  if (!app.isPackaged) return state;
  applyChannel();
  try {
    await autoUpdater.checkForUpdates();
  } catch (err) {
    if (nothingPublished(err)) {
      set({ status: 'not-available', message: 'Você está na versão mais recente (nenhuma versão nova publicada ainda).' });
      return state;
    }
    set({ status: 'error', message: `Não foi possível verificar: ${(err as Error).message}` });
  }
  return state;
}

export async function downloadUpdate(): Promise<UpdateState> {
  if (!app.isPackaged || state.status !== 'available') return state;
  try {
    await autoUpdater.downloadUpdate();
  } catch (err) {
    set({ status: 'error', message: `Falha no download: ${(err as Error).message}` });
  }
  return state;
}

export async function installUpdate(): Promise<void> {
  if (state.status !== 'downloaded') return;
  await createBackup({ automatic: true });
  log({ category: 'update', action: 'update.install', source: 'user', status: 'started', message: 'Instalando atualização (backup criado antes).' });
  setImmediate(() => autoUpdater.quitAndInstall(false, true));
}
