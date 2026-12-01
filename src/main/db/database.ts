import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, existsSync } from 'node:fs';
import { LATEST_SCHEMA_VERSION, MIGRATIONS, type Migration } from './migrations';
import { AppError } from '../core/errors';

export type DB = DatabaseSync;
type SqlValue = null | number | bigint | string | Uint8Array;

let instance: DatabaseSync | null = null;

export interface OpenResult {
  db: DatabaseSync;
  appliedMigrations: number[];
  backupBeforeMigration: string | null;
}

/**
 * Abre (ou cria) o banco, ativa WAL + chaves estrangeiras e aplica migrações.
 * Se o banco já existir e houver migrações pendentes, faz uma cópia de
 * segurança antes de migrar.
 */
export function openDatabase(file: string, opts: { backupDir?: string; migrations?: Migration[] } = {}): OpenResult {
  const migrations = opts.migrations ?? MIGRATIONS;
  const existed = file !== ':memory:' && existsSync(file);
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL
  );`);

  const current = currentSchemaVersion(db);
  const latest = migrations[migrations.length - 1]?.version ?? 0;
  if (current > latest) {
    db.close();
    throw new AppError(
      'CONFLICT',
      `O banco de dados (versão ${current}) é mais novo que este aplicativo (versão ${latest}).`,
      { hint: 'Atualize o HISTORIEI para a versão mais recente. Seus dados não foram alterados.' },
    );
  }
  const pending = migrations.filter((m) => m.version > current);
  let backupBeforeMigration: string | null = null;
  if (pending.length && existed && opts.backupDir) {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    backupBeforeMigration = `${opts.backupDir}/pre-migracao-v${current}-para-v${latest}-${Date.now()}.db`;
    copyFileSync(file, backupBeforeMigration);
  }
  const applied: number[] = [];
  for (const m of pending) {
    db.exec('BEGIN');
    try {
      db.exec(m.sql);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        m.version,
        m.name,
        new Date().toISOString(),
      );
      db.exec('COMMIT');
      applied.push(m.version);
    } catch (err) {
      db.exec('ROLLBACK');
      db.close();
      throw new AppError('INTERNAL', `Falha ao aplicar a migração ${m.version} (${m.name}).`, {
        cause: err,
        hint: backupBeforeMigration
          ? `Uma cópia do banco anterior foi salva em: ${backupBeforeMigration}`
          : undefined,
      });
    }
  }
  return { db, appliedMigrations: applied, backupBeforeMigration };
}

export function currentSchemaVersion(db: DatabaseSync): number {
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get() as { v: number | null } | undefined;
  return row?.v ?? 0;
}

export function setDb(db: DatabaseSync | null): void {
  instance = db;
}

export function getDb(): DatabaseSync {
  if (!instance) throw new AppError('INTERNAL', 'Banco de dados não inicializado.');
  return instance;
}

export function closeDb(): void {
  if (instance) {
    try {
      instance.close();
    } catch {
      /* já fechado */
    }
    instance = null;
  }
}

/* ------------------------------ Helpers SQL ------------------------------ */

export function all<T>(sql: string, ...params: SqlValue[]): T[] {
  return getDb().prepare(sql).all(...params) as T[];
}

export function get<T>(sql: string, ...params: SqlValue[]): T | undefined {
  return getDb().prepare(sql).get(...params) as T | undefined;
}

export function run(sql: string, ...params: SqlValue[]): { changes: number } {
  const r = getDb().prepare(sql).run(...params);
  return { changes: Number(r.changes) };
}

export function tx<T>(fn: () => T): T {
  const db = getDb();
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (text == null || text === '') return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export { LATEST_SCHEMA_VERSION };
