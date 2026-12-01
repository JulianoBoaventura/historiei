import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setPathsForTesting } from '../../../src/main/core/paths';
import { closeDb, openDatabase, setDb } from '../../../src/main/db/database';
import { setCipherForTesting } from '../../../src/main/services/credentials';

/** Cria pasta de dados e banco isolados para um teste. */
export function setupTestData(): { root: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'historiei-unit-'));
  setPathsForTesting({
    root,
    db: join(root, 'historiei.db'),
    media: join(root, 'media'),
    backups: join(root, 'backups'),
    logs: join(root, 'logs'),
    exports: join(root, 'exports'),
    cache: join(root, 'cache'),
    credentials: join(root, 'credentials.bin'),
    temp: join(root, 'tmp'),
  });
  const { db } = openDatabase(join(root, 'historiei.db'), { backupDir: join(root, 'backups') });
  setDb(db);
  // "Criptografia" reversível só para teste (não é segura; prova que o arquivo não guarda texto puro).
  setCipherForTesting({
    available: () => true,
    encrypt: (p) => Buffer.from(Buffer.from(p, 'utf8').map((b) => b ^ 0x5a)),
    decrypt: (d) => Buffer.from(d.map((b) => b ^ 0x5a)).toString('utf8'),
  });
  return {
    root,
    cleanup: () => {
      closeDb();
      setPathsForTesting(null);
      setCipherForTesting(null);
      rmSync(root, { recursive: true, force: true });
    },
  };
}
