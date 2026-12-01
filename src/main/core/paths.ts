import { app } from 'electron';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export interface AppPaths {
  root: string;
  db: string;
  media: string;
  backups: string;
  logs: string;
  exports: string;
  cache: string;
  credentials: string;
  temp: string;
}

let cached: AppPaths | null = null;

/**
 * Diretório de dados do usuário, separado dos arquivos do aplicativo.
 * Em Windows: %APPDATA%/HISTORIEI. Pode ser sobrescrito por HISTORIEI_DATA_DIR
 * (usado em testes para isolar dados — nunca toca os dados reais do usuário).
 */
export function getPaths(): AppPaths {
  if (cached) return cached;
  const root = process.env.HISTORIEI_DATA_DIR || join(app.getPath('appData'), 'HISTORIEI');
  const p: AppPaths = {
    root,
    db: join(root, 'historiei.db'),
    media: join(root, 'media'),
    backups: join(root, 'backups'),
    logs: join(root, 'logs'),
    exports: join(root, 'exports'),
    cache: join(root, 'cache'),
    credentials: join(root, 'credentials.bin'),
    temp: join(root, 'tmp'),
  };
  for (const dir of [p.root, p.media, p.backups, p.logs, p.exports, p.cache, p.temp]) {
    mkdirSync(dir, { recursive: true });
  }
  cached = p;
  return p;
}

/** Usado apenas em testes. */
export function setPathsForTesting(p: AppPaths | null): void {
  cached = p;
  if (p) for (const dir of [p.root, p.media, p.backups, p.logs, p.exports, p.cache, p.temp]) mkdirSync(dir, { recursive: true });
}
