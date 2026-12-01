import { app } from 'electron';
import { createHash } from 'node:crypto';
import { cpSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getDb, closeDb, LATEST_SCHEMA_VERSION, currentSchemaVersion } from '../db/database';
import { AppError } from '../core/errors';
import { getPaths } from '../core/paths';
import { log } from '../core/logger';
import { getSettings, updateSettings } from './settings';

export const BACKUP_FORMAT = 'historiei.backup.v1';
const PREFIX = 'historiei-backup-';

export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  createdAt: string;
  appVersion: string;
  schemaVersion: number;
  includesMedia: boolean;
  automatic: boolean;
  files: Array<{ path: string; bytes: number; sha256: string }>;
}

export interface BackupInfo {
  dir: string;
  manifestPath: string;
  createdAt: string;
  appVersion: string;
  schemaVersion: number;
  includesMedia: boolean;
  automatic: boolean;
  sizeBytes: number;
}

function sha256File(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(path)
      .on('data', (d) => h.update(d))
      .on('end', () => resolve(h.digest('hex')))
      .on('error', reject);
  });
}

function walk(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, base));
    else out.push(p.slice(base.length + 1));
  }
  return out;
}

export function backupDir(): string {
  const custom = getSettings().backup.directory;
  const dir = custom || getPaths().backups;
  mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Cria backup em pasta própria: banco (cópia consistente via VACUUM INTO),
 * manifesto com SHA-256 de cada arquivo e, opcionalmente, as mídias.
 * Credenciais NÃO são incluídas (ficam no cofre do sistema).
 */
export async function createBackup(opts: { includeMedia?: boolean; automatic?: boolean } = {}): Promise<BackupInfo> {
  const includeMedia = opts.includeMedia ?? getSettings().backup.includeMedia;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = join(backupDir(), `${PREFIX}${stamp}`);
  mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  try {
    const dbFile = join(dir, 'historiei.db');
    getDb().exec(`VACUUM INTO '${dbFile.replace(/'/g, "''")}'`);
    if (includeMedia) cpSync(getPaths().media, join(dir, 'media'), { recursive: true });
    const files: BackupManifest['files'] = [];
    for (const rel of walk(dir)) {
      const full = join(dir, rel);
      files.push({ path: rel.replace(/\\/g, '/'), bytes: statSync(full).size, sha256: await sha256File(full) });
    }
    const manifest: BackupManifest = {
      format: BACKUP_FORMAT,
      createdAt: new Date().toISOString(),
      appVersion: app.getVersion(),
      schemaVersion: currentSchemaVersion(getDb()),
      includesMedia: includeMedia,
      automatic: Boolean(opts.automatic),
      files,
    };
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    applyBackupRetention();
    log({
      category: 'backup',
      action: 'backup.create',
      source: opts.automatic ? 'system' : 'user',
      status: 'ok',
      durationMs: Date.now() - t0,
      message: `Backup ${opts.automatic ? 'automático ' : ''}criado (${files.length} arquivo(s)${includeMedia ? ', com mídias' : ''}).`,
      details: { dir },
    });
    return toInfo(dir, manifest);
  } catch (err) {
    rmSync(dir, { recursive: true, force: true });
    log({ level: 'error', category: 'backup', action: 'backup.create', status: 'error', message: `Falha ao criar backup: ${(err as Error).message}` });
    throw new AppError('IO', 'Não foi possível criar o backup.', { cause: err, hint: 'Verifique o espaço em disco e a pasta de destino.' });
  }
}

function toInfo(dir: string, m: BackupManifest): BackupInfo {
  return {
    dir,
    manifestPath: join(dir, 'manifest.json'),
    createdAt: m.createdAt,
    appVersion: m.appVersion,
    schemaVersion: m.schemaVersion,
    includesMedia: m.includesMedia,
    automatic: m.automatic,
    sizeBytes: m.files.reduce((a, f) => a + f.bytes, 0),
  };
}

export function listBackups(): BackupInfo[] {
  const dir = backupDir();
  const out: BackupInfo[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.startsWith(PREFIX)) continue;
    const mp = join(dir, name, 'manifest.json');
    if (!existsSync(mp)) continue;
    try {
      out.push(toInfo(join(dir, name), JSON.parse(readFileSync(mp, 'utf8')) as BackupManifest));
    } catch {
      /* manifesto ilegível: ignora */
    }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function applyBackupRetention(): void {
  const keep = getSettings().backup.retention;
  const all = listBackups();
  for (const b of all.slice(keep)) rmSync(b.dir, { recursive: true, force: true });
}

export interface VerifyResult {
  ok: boolean;
  problems: string[];
  manifest: BackupManifest | null;
  compatible: boolean;
}

export async function verifyBackup(manifestPath: string): Promise<VerifyResult> {
  const problems: string[] = [];
  if (!existsSync(manifestPath) || basename(manifestPath) !== 'manifest.json') {
    return { ok: false, problems: ['Selecione o arquivo manifest.json de uma pasta de backup do HISTORIEI.'], manifest: null, compatible: false };
  }
  let m: BackupManifest;
  try {
    m = JSON.parse(readFileSync(manifestPath, 'utf8')) as BackupManifest;
  } catch {
    return { ok: false, problems: ['Manifesto corrompido.'], manifest: null, compatible: false };
  }
  if (m.format !== BACKUP_FORMAT) problems.push('Formato de backup desconhecido.');
  const dir = dirname(manifestPath);
  for (const f of m.files ?? []) {
    const full = join(dir, f.path);
    if (!full.startsWith(dir)) {
      problems.push(`Caminho inválido no manifesto: ${f.path}`);
      continue;
    }
    if (!existsSync(full)) {
      problems.push(`Arquivo ausente: ${f.path}`);
      continue;
    }
    if ((await sha256File(full)) !== f.sha256) problems.push(`Arquivo alterado ou corrompido: ${f.path}`);
  }
  const dbFile = join(dir, 'historiei.db');
  if (existsSync(dbFile)) {
    try {
      const db = new DatabaseSync(dbFile, { readOnly: true });
      const r = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
      db.close();
      if (r.integrity_check !== 'ok') problems.push(`Banco do backup falhou na verificação de integridade: ${r.integrity_check}`);
    } catch (err) {
      problems.push(`Banco do backup ilegível: ${(err as Error).message}`);
    }
  } else problems.push('Banco de dados ausente no backup.');
  const compatible = (m.schemaVersion ?? 0) <= LATEST_SCHEMA_VERSION;
  if (!compatible) problems.push(`O backup é de uma versão mais nova do HISTORIEI (esquema ${m.schemaVersion}). Atualize o aplicativo antes de restaurar.`);
  log({ category: 'backup', action: 'backup.verify', source: 'user', status: problems.length ? 'error' : 'ok', message: problems.length ? `Backup com ${problems.length} problema(s).` : 'Backup verificado com sucesso.', details: { dir } });
  return { ok: problems.length === 0, problems, manifest: m, compatible };
}

/**
 * Restaura um backup. Antes, salva o estado atual em "pre-restauracao-*".
 * O aplicativo é reiniciado em seguida.
 */
export async function restoreBackup(manifestPath: string): Promise<{ safetyCopy: string }> {
  const v = await verifyBackup(manifestPath);
  if (!v.ok || !v.manifest) throw new AppError('VALIDATION', 'Backup inválido; restauração cancelada.', { details: { problems: v.problems } });
  const safety = await createBackup({ includeMedia: v.manifest.includesMedia, automatic: false });
  const safetyDir = join(dirname(safety.dir), `pre-restauracao-${basename(safety.dir)}`);
  cpSync(safety.dir, safetyDir, { recursive: true });
  log({ level: 'warn', category: 'backup', action: 'backup.restore', source: 'user', status: 'started', message: 'Restauração iniciada. O aplicativo será reiniciado.', details: { from: dirname(manifestPath), safetyCopy: safetyDir } });
  const paths = getPaths();
  closeDb();
  for (const ext of ['', '-wal', '-shm']) rmSync(paths.db + ext, { force: true });
  copyFileSync(join(dirname(manifestPath), 'historiei.db'), paths.db);
  if (v.manifest.includesMedia && existsSync(join(dirname(manifestPath), 'media'))) {
    rmSync(paths.media, { recursive: true, force: true });
    cpSync(join(dirname(manifestPath), 'media'), paths.media, { recursive: true });
  }
  setTimeout(() => {
    app.relaunch();
    app.exit(0);
  }, 300);
  return { safetyCopy: safetyDir };
}

let timer: NodeJS.Timeout | null = null;

export function scheduleAutoBackup(): void {
  if (timer) clearInterval(timer);
  const check = () => {
    const s = getSettings().backup;
    if (!s.autoEnabled) return;
    const last = listBackups()[0];
    if (!last || Date.now() - Date.parse(last.createdAt) > s.intervalHours * 3600_000) {
      createBackup({ automatic: true }).catch(() => undefined);
    }
  };
  setTimeout(check, 60_000);
  timer = setInterval(check, 60 * 60_000);
}

export function stopAutoBackup(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

export { updateSettings };
