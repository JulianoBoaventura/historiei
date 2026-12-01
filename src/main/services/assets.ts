import type { Asset, AssetKind, AssetOrigin, GenerationMeta } from '@shared/types';
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { findById, findMany, insertObj, updateObj, type TableSpec } from '../db/mapper';
import { likeContains, run } from '../db/database';
import { newId, nowIso } from '../core/ids';
import { AppError, notFound } from '../core/errors';
import { getPaths } from '../core/paths';
import { log } from '../core/logger';
import { getProject, touchProject } from './projects';
import { probe } from './ffmpeg';

export const ASSET_SPEC: TableSpec = { table: 'assets', json: ['tags', 'generation'], bool: ['favorite'] };

const MIME: Record<string, { mime: string; kind: AssetKind }> = {
  '.png': { mime: 'image/png', kind: 'image' },
  '.jpg': { mime: 'image/jpeg', kind: 'image' },
  '.jpeg': { mime: 'image/jpeg', kind: 'image' },
  '.webp': { mime: 'image/webp', kind: 'image' },
  '.gif': { mime: 'image/gif', kind: 'image' },
  '.mp3': { mime: 'audio/mpeg', kind: 'audio' },
  '.wav': { mime: 'audio/wav', kind: 'audio' },
  '.m4a': { mime: 'audio/mp4', kind: 'audio' },
  '.aac': { mime: 'audio/aac', kind: 'audio' },
  '.ogg': { mime: 'audio/ogg', kind: 'audio' },
  '.flac': { mime: 'audio/flac', kind: 'audio' },
  '.mp4': { mime: 'video/mp4', kind: 'video' },
  '.mov': { mime: 'video/quicktime', kind: 'video' },
  '.webm': { mime: 'video/webm', kind: 'video' },
  '.mkv': { mime: 'video/x-matroska', kind: 'video' },
  '.srt': { mime: 'application/x-subrip', kind: 'subtitle' },
  '.vtt': { mime: 'text/vtt', kind: 'subtitle' },
  '.json': { mime: 'application/json', kind: 'subtitle' },
};

export const IMPORT_EXTENSIONS = {
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif'],
  audio: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'],
  video: ['mp4', 'mov', 'webm', 'mkv'],
};

/** Limite de importação por arquivo (2 GB) — evita travar o disco com arquivos acidentais. */
const MAX_IMPORT_BYTES = 2 * 1024 ** 3;

export function mimeFor(file: string): { mime: string; kind: AssetKind } | undefined {
  return MIME[extname(file).toLowerCase()];
}

export function projectMediaDir(projectId: string): string {
  const dir = join(getPaths().media, projectId);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Caminho absoluto de um asset — sempre dentro da pasta de mídia (protege contra path traversal). */
export function assetPath(a: Pick<Asset, 'projectId' | 'fileName'>): string {
  const safeName = basename(a.fileName);
  return join(getPaths().media, basename(a.projectId), safeName);
}

export function listAssets(filter: { projectId?: string; kind?: AssetKind; search?: string }): Asset[] {
  const where: string[] = [];
  const params: string[] = [];
  if (filter.projectId) {
    where.push('project_id = ?');
    params.push(filter.projectId);
  }
  if (filter.kind) {
    where.push('kind = ?');
    params.push(filter.kind);
  }
  if (filter.search) {
    where.push("(norm(title) LIKE ? ESCAPE '\\' OR norm(tags) LIKE ? ESCAPE '\\')");
    const like = likeContains(filter.search);
    params.push(like, like);
  }
  return findMany<Asset>(ASSET_SPEC, `${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT 2000`, ...params);
}

export function getAsset(id: string): Asset {
  const a = findById<Asset>(ASSET_SPEC, id);
  if (!a) throw notFound('Arquivo de mídia');
  return a;
}

/** Registra um arquivo que já está na pasta de mídia do projeto. */
export async function registerAsset(input: {
  projectId: string;
  fileName: string;
  kind: AssetKind;
  origin: AssetOrigin;
  title: string;
  mime: string;
  generation?: GenerationMeta | null;
  correlationId?: string | null;
  tags?: string[];
  skipProbe?: boolean;
}): Promise<Asset> {
  const id = newId('ast_');
  const full = assetPath({ projectId: input.projectId, fileName: input.fileName });
  const size = statSync(full).size;
  let meta = { durationMs: null as number | null, width: null as number | null, height: null as number | null };
  if (!input.skipProbe && input.kind !== 'subtitle' && input.kind !== 'document') {
    try {
      meta = await probe(full);
    } catch {
      /* sem ffprobe: segue sem metadados */
    }
  }
  const asset: Asset = {
    id,
    projectId: input.projectId,
    kind: input.kind,
    origin: input.origin,
    title: input.title,
    fileName: input.fileName,
    mime: input.mime,
    sizeBytes: size,
    durationMs: meta.durationMs,
    width: meta.width,
    height: meta.height,
    tags: input.tags ?? [],
    favorite: false,
    generation: input.generation ?? null,
    correlationId: input.correlationId ?? null,
    createdAt: nowIso(),
  };
  insertObj(ASSET_SPEC, asset as unknown as Record<string, unknown>);
  touchProject(input.projectId);
  return asset;
}

export async function writeGeneratedAsset(input: {
  projectId: string;
  data: Buffer;
  ext: string;
  kind: AssetKind;
  title: string;
  generation: GenerationMeta;
  correlationId: string;
  origin?: AssetOrigin;
}): Promise<Asset> {
  const fileName = `${newId('f_')}.${input.ext.replace(/^\./, '')}`;
  writeFileSync(join(projectMediaDir(input.projectId), fileName), input.data);
  const info = mimeFor(fileName);
  const asset = await registerAsset({
    projectId: input.projectId,
    fileName,
    kind: input.kind,
    origin: input.origin ?? 'generated',
    title: input.title,
    mime: info?.mime ?? 'application/octet-stream',
    generation: input.generation,
    correlationId: input.correlationId,
  });
  log({
    category: input.kind === 'image' ? 'image' : input.kind === 'audio' ? 'audio' : 'video',
    action: `${input.kind}.generated`,
    status: 'ok',
    projectId: input.projectId,
    correlationId: input.correlationId,
    message: `Mídia gerada salva: ${input.title}`,
    details: { assetId: asset.id, providerId: input.generation.providerId, model: input.generation.model, bytes: asset.sizeBytes },
  });
  return asset;
}

export async function importFiles(projectId: string, files: string[]): Promise<{ imported: Asset[]; skipped: Array<{ file: string; reason: string }> }> {
  getProject(projectId);
  const imported: Asset[] = [];
  const skipped: Array<{ file: string; reason: string }> = [];
  for (const file of files) {
    const info = mimeFor(file);
    if (!info || info.kind === 'subtitle') {
      skipped.push({ file: basename(file), reason: 'Formato não suportado' });
      continue;
    }
    if (!existsSync(file)) {
      skipped.push({ file: basename(file), reason: 'Arquivo não encontrado' });
      continue;
    }
    const size = statSync(file).size;
    if (size > MAX_IMPORT_BYTES) {
      skipped.push({ file: basename(file), reason: 'Arquivo maior que 2 GB' });
      continue;
    }
    const fileName = `${newId('f_')}${extname(file).toLowerCase()}`;
    copyFileSync(file, join(projectMediaDir(projectId), fileName));
    const a = await registerAsset({
      projectId,
      fileName,
      kind: info.kind,
      origin: 'imported',
      title: basename(file, extname(file)),
      mime: info.mime,
    });
    imported.push(a);
  }
  log({
    category: imported.some((a) => a.kind === 'video') ? 'video' : imported.some((a) => a.kind === 'audio') ? 'audio' : 'image',
    action: 'assets.import',
    source: 'user',
    status: skipped.length && !imported.length ? 'error' : 'ok',
    projectId,
    message: `${imported.length} arquivo(s) importado(s)${skipped.length ? `, ${skipped.length} ignorado(s)` : ''}.`,
    details: { skipped },
  });
  return { imported, skipped };
}

export function updateAsset(id: string, patch: Partial<Pick<Asset, 'title' | 'tags' | 'favorite'>>): Asset {
  getAsset(id);
  updateObj(ASSET_SPEC, id, patch);
  return getAsset(id);
}

export function deleteAsset(id: string): void {
  const a = getAsset(id);
  const usedIn = findMany<{ id: string; title: string }>({ table: 'compositions' }, 'WHERE tracks LIKE ?', `%"${id}"%`);
  if (usedIn.length) {
    throw new AppError('CONFLICT', `Este arquivo está em uso na composição "${usedIn[0]!.title}".`, {
      hint: 'Remova o clipe da timeline antes de excluir o arquivo.',
    });
  }
  run('DELETE FROM assets WHERE id = ?', id);
  rmSync(assetPath(a), { force: true });
  log({ level: 'warn', category: a.kind === 'image' ? 'image' : a.kind === 'audio' ? 'audio' : 'video', action: 'assets.delete', source: 'user', status: 'ok', projectId: a.projectId, message: `Arquivo excluído: ${a.title}` });
}
