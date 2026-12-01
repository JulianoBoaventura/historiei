/** Substituto mínimo do módulo `electron` para testes unitários do processo principal (sem abrir Electron). */
import { tmpdir } from 'node:os';

export const app = {
  getVersion: () => '0.0.0-test',
  getPath: () => tmpdir(),
  getAppPath: () => process.cwd(),
  isPackaged: false,
  relaunch: () => undefined,
  exit: () => undefined,
  quit: () => undefined,
};
export const safeStorage = {
  isEncryptionAvailable: () => false,
  encryptString: () => {
    throw new Error('safeStorage indisponível nos testes');
  },
  decryptString: () => {
    throw new Error('safeStorage indisponível nos testes');
  },
};
export const dialog = {};
export const shell = {};
export const protocol = { registerSchemesAsPrivileged: () => undefined, handle: () => undefined };
export const ipcMain = { handle: () => undefined };
export class BrowserWindow {}
export default { app, safeStorage, dialog, shell, protocol, ipcMain, BrowserWindow };
