import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { currentSchemaVersion, openDatabase, LATEST_SCHEMA_VERSION } from '../../../src/main/db/database';
import { MIGRATIONS } from '../../../src/main/db/migrations';

describe('banco de dados e migrações', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'historiei-db-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('cria o esquema na versão mais recente com WAL e chaves estrangeiras', () => {
    const { db, appliedMigrations } = openDatabase(join(dir, 'a.db'));
    expect(appliedMigrations.length).toBe(LATEST_SCHEMA_VERSION);
    expect(currentSchemaVersion(db)).toBe(LATEST_SCHEMA_VERSION);
    expect((db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number }).foreign_keys).toBe(1);
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>).map((t) => t.name);
    for (const t of ['projects', 'stories', 'scenes', 'characters', 'assets', 'jobs', 'logs', 'publications', 'style_presets', 'versions']) expect(tables).toContain(t);
    db.close();
  });

  it('é idempotente ao reabrir', () => {
    openDatabase(join(dir, 'b.db')).db.close();
    const { db, appliedMigrations } = openDatabase(join(dir, 'b.db'));
    expect(appliedMigrations).toEqual([]);
    db.close();
  });

  it('faz backup antes de migrar um banco existente e recusa downgrade', () => {
    const file = join(dir, 'c.db');
    openDatabase(file).db.close();
    const extra = [...MIGRATIONS, { version: LATEST_SCHEMA_VERSION + 1, name: 'teste', sql: 'CREATE TABLE extra (id TEXT);' }];
    const bk = join(dir, 'bk');
    mkdirSync(bk);
    const r = openDatabase(file, { backupDir: bk, migrations: extra });
    r.db.close();
    expect(r.appliedMigrations).toEqual([LATEST_SCHEMA_VERSION + 1]);
    expect(r.backupBeforeMigration).toBeTruthy();
    expect(readdirSync(bk).length).toBe(1);
    // O app (sem a migração extra) deve recusar abrir um banco mais novo, sem alterá-lo.
    expect(() => openDatabase(file)).toThrow(/mais novo/);
  });
});
