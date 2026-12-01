import { app, BrowserWindow, dialog, session, shell } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getPaths } from './core/paths';
import { configureLogger, log } from './core/logger';
import { bus } from './core/events';
import { openDatabase, setDb, closeDb } from './db/database';
import { getSettings } from './services/settings';
import { ensureBuiltinStyles } from './services/styles';
import { addFromFile, recoverInterruptedReferences } from './services/references';
import { recoverInterruptedJobs, setJobConcurrency, cancelAllJobs } from './core/jobs';
import { recoverInterruptedMessages, cancelAllChats } from './services/chat';
import { applyRetention } from './services/logs';
import { registerIpc } from './ipc/router';
import { importFiles } from './services/assets';
import { isAllowedExternal } from './ipc/handlers';
import { registerMediaProtocol, registerMediaSchemePrivileges } from './media-protocol';
import { initUpdater } from './services/updater';
import { scheduleAutoBackup, stopAutoBackup } from './services/backup';
import { IPC_EVENTS, type IpcEvent } from '@shared/ipc';
import { toAppError } from './core/errors';

app.setName('HISTORIEI');
if (process.platform === 'win32') app.setAppUserModelId('com.historiei.app');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

registerMediaSchemePrivileges();

let mainWindow: BrowserWindow | null = null;
const DEV_URL = process.env.ELECTRON_RENDERER_URL;
const RENDERER_FILE = join(__dirname, '../renderer/index.html');
const RENDERER_FILE_URL = pathToFileURL(RENDERER_FILE).href;

/** Origens confiáveis para o renderer (dev server local ou o arquivo empacotado). */
function isTrustedUrl(url: string): boolean {
  if (DEV_URL && !app.isPackaged) {
    try {
      return new URL(url).origin === new URL(DEV_URL).origin;
    } catch {
      return false;
    }
  }
  return url.split('#')[0]!.split('?')[0] === RENDERER_FILE_URL;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#0B0B10',
    title: 'HISTORIEI',
    icon: join(__dirname, '../../resources/icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: true,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  // Bloqueia navegação para fora do app e abertura de novas janelas.
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!isTrustedUrl(url)) {
      e.preventDefault();
      if (isAllowedExternal(url)) void shell.openExternal(url);
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternal(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-attach-webview', (e) => e.preventDefault());

  if (DEV_URL && !app.isPackaged) void mainWindow.loadURL(DEV_URL);
  else void mainWindow.loadFile(RENDERER_FILE);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function hardenSession(): void {
  const ses = session.defaultSession;
  // Nenhuma permissão de hardware/notificação/geolocalização é concedida ao renderer.
  ses.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'clipboard-sanitized-write'));
  ses.setPermissionCheckHandler((_wc, permission) => permission === 'clipboard-sanitized-write');
}

function bootstrap(): void {
  const paths = getPaths();
  configureLogger({ technicalLogDir: paths.logs });
  try {
    const { db, appliedMigrations, backupBeforeMigration } = openDatabase(paths.db, { backupDir: paths.backups });
    setDb(db);
    const s = getSettings();
    setJobConcurrency(s.maxConcurrentJobs);
    ensureBuiltinStyles();
    recoverInterruptedJobs();
    recoverInterruptedReferences();
    recoverInterruptedMessages();
    applyRetention(s.logRetentionDays);
    log({
      category: 'app',
      action: 'app.start',
      status: 'ok',
      message: `HISTORIEI ${app.getVersion()} iniciado.`,
      details: { electron: process.versions.electron, platform: process.platform, appliedMigrations, backupBeforeMigration },
    });
  } catch (err) {
    const e = toAppError(err);
    dialog.showErrorBox('HISTORIEI — não foi possível abrir os dados', `${e.message}\n\n${e.hint ?? ''}\n\nPasta de dados: ${paths.root}`);
    app.exit(1);
    return;
  }

  bus.on('renderer', (event: IpcEvent, payload: unknown) => {
    if (!IPC_EVENTS.includes(event)) return;
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(event, payload);
  });

  hardenSession();
  registerMediaProtocol();
  registerIpc(() => mainWindow, isTrustedUrl);
  createWindow();
  initUpdater();
  scheduleAutoBackup();
  // Gancho exclusivo dos testes E2E (diálogos nativos não são automatizáveis). Nunca ativo no app empacotado.
  if (process.env.HISTORIEI_E2E === '1' && !app.isPackaged) {
    (globalThis as Record<string, unknown>).__historieiTest = { importFiles, addReferenceFile: addFromFile };
  }
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(bootstrap);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on('before-quit', () => {
  cancelAllJobs();
  cancelAllChats();
  stopAutoBackup();
  try {
    log({ category: 'app', action: 'app.quit', status: 'ok', message: 'HISTORIEI encerrado.' });
  } catch {
    /* banco já fechado */
  }
  closeDb();
});

process.on('uncaughtException', (err) => {
  try {
    log({ level: 'error', category: 'system', action: 'process.uncaught', status: 'error', message: `Erro não tratado: ${err.message}` });
  } catch {
    console.error(err);
  }
});
process.on('unhandledRejection', (reason) => {
  try {
    log({ level: 'error', category: 'system', action: 'process.unhandledRejection', status: 'error', message: `Promessa rejeitada sem tratamento: ${String((reason as Error)?.message ?? reason)}` });
  } catch {
    console.error(reason);
  }
});
