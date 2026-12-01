import Zernio from '@zernio/node';
import { readFileSync } from 'node:fs';
import type { Publication, PublicationStatus, PublicationTarget } from '@shared/types';
import { findById, findMany, insertObj, updateObj, type TableSpec } from '../db/mapper';
import { run } from '../db/database';
import { newCorrelationId, newId, nowIso } from '../core/ids';
import { AppError, notFound, toAppError } from '../core/errors';
import { log } from '../core/logger';
import { requireCredential } from './credentials';
import { assetPath, getAsset } from './assets';

const SPEC: TableSpec = { table: 'publications', json: ['assetIds', 'hashtags', 'targets', 'lastResponse'], bool: ['publishNow'] };

export interface ZernioAccount {
  id: string;
  platform: string;
  username: string;
  displayName: string;
  active: boolean;
}

let accountsCache: { at: number; accounts: ZernioAccount[] } | null = null;

type ZernioClient = InstanceType<typeof Zernio>;
let clientFactory: () => ZernioClient = () => new Zernio({ apiKey: requireCredential('zernio'), timeout: 300_000 });

export function setZernioClientForTesting(f: (() => ZernioClient) | null): void {
  clientFactory = f ?? (() => new Zernio({ apiKey: requireCredential('zernio'), timeout: 300_000 }));
  accountsCache = null;
}

function zernioError(err: unknown): AppError {
  const e = err as { statusCode?: number; status?: number; message?: string; code?: string; type?: string };
  const status = e.statusCode ?? e.status;
  const base = toAppError({ ...e, status, message: e.message });
  if (e.code) base.details && Object.assign(base.details, { zernioCode: e.code });
  return base;
}

/** Lista contas conectadas na Zernio (fonte da verdade sobre redes suportadas na conta). */
export async function listZernioAccounts(refresh: boolean): Promise<ZernioAccount[]> {
  if (!refresh && accountsCache && Date.now() - accountsCache.at < 5 * 60_000) return accountsCache.accounts;
  try {
    const z = clientFactory();
    const { data } = await z.accounts.listAccounts();
    const list = ((data as { accounts?: Array<Record<string, unknown>> })?.accounts ?? []).map((a) => ({
      id: String(a._id ?? ''),
      platform: String(a.platform ?? ''),
      username: String(a.username ?? ''),
      displayName: String(a.displayName ?? a.username ?? ''),
      active: a.isActive !== false,
    }));
    accountsCache = { at: Date.now(), accounts: list };
    log({ category: 'publish', action: 'zernio.accounts', status: 'ok', message: `${list.length} conta(s) conectada(s) na Zernio.` });
    return list;
  } catch (err) {
    const e = zernioError(err);
    log({ level: 'error', category: 'publish', action: 'zernio.accounts', status: 'error', message: `Falha ao listar contas da Zernio: ${e.message}` });
    throw e;
  }
}

export async function testZernio(): Promise<string> {
  const accounts = await listZernioAccounts(true);
  return `Conexão OK. ${accounts.length} conta(s) social(is) conectada(s).`;
}

export function listPublications(projectId?: string): Publication[] {
  return projectId
    ? findMany<Publication>(SPEC, 'WHERE project_id = ? ORDER BY COALESCE(scheduled_for, created_at) DESC', projectId)
    : findMany<Publication>(SPEC, 'ORDER BY COALESCE(scheduled_for, created_at) DESC LIMIT 1000');
}

export function getPublication(id: string): Publication {
  const p = findById<Publication>(SPEC, id);
  if (!p) throw notFound('Publicação');
  return p;
}

const CAPTION_LIMIT = 2200;

export function saveDraft(input: {
  id?: string;
  projectId: string | null;
  assetIds: string[];
  title: string;
  content: string;
  hashtags: string[];
  targets: PublicationTarget[];
  scheduledFor: string | null;
  publishNow: boolean;
}): Publication {
  for (const a of input.assetIds) getAsset(a);
  if (input.scheduledFor && Number.isNaN(Date.parse(input.scheduledFor))) throw new AppError('VALIDATION', 'Data de agendamento inválida.');
  const now = nowIso();
  if (input.id) {
    const cur = getPublication(input.id);
    if (cur.remotePostId) throw new AppError('CONFLICT', 'Esta publicação já foi enviada à Zernio e não pode ser editada aqui.');
    updateObj(SPEC, input.id, { ...input, id: undefined, status: 'draft', updatedAt: now });
    return getPublication(input.id);
  }
  const p: Publication = {
    id: newId('pub_'),
    projectId: input.projectId,
    assetIds: input.assetIds,
    content: input.content,
    title: input.title,
    hashtags: input.hashtags,
    targets: input.targets,
    scheduledFor: input.scheduledFor,
    publishNow: input.publishNow,
    status: 'draft',
    remotePostId: null,
    idempotencyKey: `historiei-${newId()}`,
    lastError: null,
    lastResponse: null,
    createdAt: now,
    updatedAt: now,
  };
  insertObj(SPEC, p as unknown as Record<string, unknown>);
  log({ category: 'publish', action: 'publication.draft', source: 'user', status: 'ok', projectId: p.projectId, message: `Rascunho de publicação salvo: ${p.title || p.content.slice(0, 40)}` });
  return p;
}

export function mapZernioStatus(s: string | undefined): PublicationStatus {
  switch (s) {
    case 'draft':
      return 'draft';
    case 'pending_approval':
    case 'scheduled':
      return 'scheduled';
    case 'publishing':
      return 'processing';
    case 'published':
      return 'published';
    case 'partial':
      return 'partial';
    case 'failed':
      return 'failed';
    case 'cancelled':
      return 'cancelled';
    default:
      return 'unknown';
  }
}

export function buildCaption(content: string, hashtags: string[]): string {
  const tags = hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ');
  return [content.trim(), tags].filter(Boolean).join('\n\n');
}

/**
 * Envia a publicação à Zernio. Proteções:
 * - exige confirmação explícita (validada no contrato IPC);
 * - não reenvia se já houver ID remoto (evita duplicidade);
 * - usa Idempotency-Key estável por publicação para retries seguros.
 */
export async function submitPublication(id: string): Promise<Publication> {
  const pub = getPublication(id);
  if (pub.remotePostId) throw new AppError('CONFLICT', 'Esta publicação já foi enviada. Use "Atualizar status".');
  if (!pub.targets.length) throw new AppError('VALIDATION', 'Selecione ao menos uma conta de destino.');
  if (!pub.publishNow && !pub.scheduledFor) throw new AppError('VALIDATION', 'Defina uma data de agendamento ou marque "publicar agora".');
  if (pub.scheduledFor && !pub.publishNow && Date.parse(pub.scheduledFor) < Date.now()) throw new AppError('VALIDATION', 'A data de agendamento está no passado.');
  const caption = buildCaption(pub.content, pub.hashtags);
  if (caption.length > CAPTION_LIMIT) throw new AppError('VALIDATION', `A legenda tem ${caption.length} caracteres; o limite usual é ${CAPTION_LIMIT}.`);
  const correlationId = newCorrelationId();
  const z = clientFactory();
  updateObj(SPEC, id, { status: 'processing', lastError: null, updatedAt: nowIso() });
  try {
    const mediaItems: Array<{ type: 'image' | 'video'; url: string }> = [];
    for (const assetId of pub.assetIds) {
      const a = getAsset(assetId);
      if (a.kind !== 'image' && a.kind !== 'video') throw new AppError('VALIDATION', `"${a.title}" não é imagem nem vídeo.`);
      const { data: presign } = await z.media.getMediaPresignedUrl({
        body: { filename: a.fileName, contentType: a.mime as 'video/mp4', size: a.sizeBytes },
      });
      const p = presign as { uploadUrl?: string; publicUrl?: string };
      if (!p?.uploadUrl || !p.publicUrl) throw new AppError('PROVIDER_ERROR', 'A Zernio não retornou URL de upload.');
      const put = await fetch(p.uploadUrl, { method: 'PUT', body: readFileSync(assetPath(a)), headers: { 'Content-Type': a.mime } });
      if (!put.ok) throw new AppError('PROVIDER_ERROR', `Falha no upload da mídia (${put.status}).`);
      mediaItems.push({ type: a.kind, url: p.publicUrl });
      log({ category: 'publish', action: 'zernio.media.upload', status: 'ok', projectId: pub.projectId, correlationId, message: `Mídia enviada à Zernio: ${a.title}`, details: { bytes: a.sizeBytes } });
    }
    const { data } = await z.posts.createPost({
      body: {
        title: pub.title || undefined,
        content: caption,
        mediaItems,
        platforms: pub.targets.map((t) => ({ platform: t.platform, accountId: t.accountId })),
        ...(pub.publishNow ? { publishNow: true } : { scheduledFor: pub.scheduledFor! }),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        externalId: pub.id,
      },
      headers: { 'Idempotency-Key': pub.idempotencyKey },
    });
    const post = (data as { post?: { _id?: string; status?: string }; message?: string; warnings?: string[] })?.post;
    if (!post?._id) throw new AppError('PROVIDER_ERROR', 'A Zernio não confirmou a criação da publicação.');
    const status = mapZernioStatus(post.status);
    updateObj(SPEC, id, {
      remotePostId: post._id,
      status,
      lastResponse: { status: post.status, warnings: (data as { warnings?: string[] }).warnings ?? [] },
      updatedAt: nowIso(),
    });
    log({
      category: 'publish',
      action: 'zernio.post.create',
      source: 'user',
      status: 'ok',
      projectId: pub.projectId,
      correlationId,
      message: `Zernio confirmou a publicação (${status === 'published' ? 'publicada' : status === 'scheduled' ? `agendada para ${pub.scheduledFor}` : status}).`,
      details: { remotePostId: post._id, targets: pub.targets.map((t) => t.platform) },
    });
    return getPublication(id);
  } catch (err) {
    const e = err instanceof AppError ? err : zernioError(err);
    updateObj(SPEC, id, { status: 'failed', lastError: e.hint ? `${e.message} ${e.hint}` : e.message, updatedAt: nowIso() });
    log({ level: 'error', category: 'publish', action: 'zernio.post.create', source: 'user', status: 'error', projectId: pub.projectId, correlationId, message: `Falha ao enviar publicação: ${e.message}` });
    throw e;
  }
}

export async function refreshPublication(id: string): Promise<Publication> {
  const pub = getPublication(id);
  if (!pub.remotePostId) return pub;
  try {
    const { data } = await clientFactory().posts.getPost({ path: { postId: pub.remotePostId } });
    const post = (data as { post?: { status?: string; platforms?: Array<{ platform?: string; status?: string; platformPostUrl?: string | null; errorMessage?: string }> } })?.post;
    const status = mapZernioStatus(post?.status);
    const failures = (post?.platforms ?? []).filter((p) => p.status === 'failed').map((p) => `${p.platform}: ${p.errorMessage ?? 'falhou'}`);
    updateObj(SPEC, id, {
      status,
      lastError: failures.length ? failures.join('; ') : null,
      lastResponse: { status: post?.status, platforms: post?.platforms ?? [] },
      updatedAt: nowIso(),
    });
    log({ category: 'publish', action: 'zernio.post.status', status: 'ok', projectId: pub.projectId, message: `Status da publicação atualizado: ${status}` });
    return getPublication(id);
  } catch (err) {
    throw zernioError(err);
  }
}

/** Cancela um agendamento na Zernio (remove o post agendado). */
export async function cancelPublication(id: string): Promise<Publication> {
  const pub = getPublication(id);
  if (pub.remotePostId) {
    if (pub.status === 'published' || pub.status === 'partial') {
      throw new AppError('CONFLICT', 'Publicações já publicadas não são canceladas por aqui. Remova diretamente na rede social ou na Zernio.');
    }
    try {
      await clientFactory().posts.deletePost({ path: { postId: pub.remotePostId } });
    } catch (err) {
      throw zernioError(err);
    }
  }
  updateObj(SPEC, id, { status: 'cancelled', updatedAt: nowIso() });
  log({ level: 'warn', category: 'publish', action: 'publication.cancel', source: 'user', status: 'ok', projectId: pub.projectId, message: 'Publicação cancelada.' });
  return getPublication(id);
}

export function deletePublication(id: string): void {
  const pub = getPublication(id);
  if (pub.remotePostId && (pub.status === 'scheduled' || pub.status === 'processing')) {
    throw new AppError('CONFLICT', 'Cancele o agendamento antes de excluir o registro.');
  }
  run('DELETE FROM publications WHERE id = ?', id);
}
