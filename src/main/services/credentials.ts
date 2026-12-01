import { safeStorage } from 'electron';
import { existsSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs';
import { getPaths } from '../core/paths';
import { AppError, notConfigured } from '../core/errors';
import { log } from '../core/logger';
import { getProviderDef } from '@shared/providers';

/**
 * Armazenamento de credenciais criptografado com o cofre do sistema operacional
 * (Electron safeStorage → DPAPI no Windows, Keychain no macOS, libsecret no Linux).
 *
 * - O arquivo nunca contém texto puro.
 * - Segredos NUNCA são enviados ao renderer, gravados no banco, em logs ou em backups.
 */

type Store = Record<string, Record<string, string>>;

export interface Cipher {
  available(): boolean;
  encrypt(plain: string): Buffer;
  decrypt(data: Buffer): string;
}

const electronCipher: Cipher = {
  available: () => safeStorage.isEncryptionAvailable(),
  encrypt: (p) => safeStorage.encryptString(p),
  decrypt: (d) => safeStorage.decryptString(d),
};

let cipher: Cipher = electronCipher;
let memory: Store | null = null;

export function setCipherForTesting(c: Cipher | null): void {
  cipher = c ?? electronCipher;
  memory = null;
}

function load(): Store {
  if (memory) return memory;
  const file = getPaths().credentials;
  if (!existsSync(file)) {
    memory = {};
    return memory;
  }
  if (!cipher.available()) {
    throw new AppError('FORBIDDEN', 'O cofre de credenciais do sistema não está disponível.', {
      hint: 'No Windows isso é raro; reinicie o aplicativo. No Linux, instale/ative um chaveiro (libsecret).',
    });
  }
  try {
    memory = JSON.parse(cipher.decrypt(readFileSync(file))) as Store;
  } catch (err) {
    throw new AppError('INTERNAL', 'Não foi possível ler o cofre de credenciais.', {
      cause: err,
      hint: 'O arquivo pode ter sido criado por outro usuário do Windows. Cadastre as chaves novamente.',
    });
  }
  return memory;
}

function persist(store: Store): void {
  if (!cipher.available()) {
    throw new AppError('FORBIDDEN', 'Criptografia do sistema indisponível: a credencial não foi salva.', {
      hint: 'O HISTORIEI não grava segredos sem criptografia.',
    });
  }
  const file = getPaths().credentials;
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, cipher.encrypt(JSON.stringify(store)), { mode: 0o600 });
  renameSync(tmp, file);
  memory = store;
}

export function setCredential(providerId: string, fields: Record<string, string>): void {
  const def = getProviderDef(providerId);
  if (!def) throw new AppError('VALIDATION', `Provedor desconhecido: ${providerId}`);
  const clean: Record<string, string> = {};
  for (const f of def.fields) {
    const v = fields[f.key]?.trim();
    if (v) clean[f.key] = v;
  }
  if (!Object.keys(clean).length) throw new AppError('VALIDATION', 'Informe ao menos a chave de API.');
  const store = { ...load(), [providerId]: clean };
  persist(store);
  log({
    category: 'credentials',
    action: 'credentials.set',
    source: 'user',
    status: 'ok',
    message: `Credencial de ${def.label} salva no cofre do sistema.`,
    details: { providerId, fields: Object.keys(clean) },
  });
}

export function removeCredential(providerId: string): void {
  const store = { ...load() };
  if (!store[providerId]) return;
  delete store[providerId];
  persist(store);
  log({
    category: 'credentials',
    action: 'credentials.remove',
    source: 'user',
    status: 'ok',
    message: `Credencial de ${getProviderDef(providerId)?.label ?? providerId} removida.`,
    details: { providerId },
  });
}

export function hasCredential(providerId: string): boolean {
  try {
    return Boolean(load()[providerId]?.apiKey);
  } catch {
    return false;
  }
}

/** Uso exclusivo do processo principal (adaptadores de provedores). */
export function requireCredential(providerId: string, field = 'apiKey'): string {
  const v = load()[providerId]?.[field];
  if (!v) throw notConfigured(getProviderDef(providerId)?.label ?? providerId);
  return v;
}

export function wipeCredentialsFile(): void {
  rmSync(getPaths().credentials, { force: true });
  memory = {};
}
