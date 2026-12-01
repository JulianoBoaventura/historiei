import type { Clip, Composition, RenderPreset, Track } from '@shared/types';
import { findById, findMany, insertObj, updateObj, type TableSpec } from '../db/mapper';
import { run } from '../db/database';
import { newId, nowIso } from '../core/ids';
import { AppError, notFound } from '../core/errors';
import { log } from '../core/logger';
import { snapshot } from './versions';
import { getProject, touchProject } from './projects';
import { getAsset } from './assets';
import { getStyle } from './styles';
import { CAMERA_FX, type CameraFx } from '@shared/types';

const SPEC: TableSpec = { table: 'compositions', json: ['tracks'] };

export const RENDER_PRESETS: RenderPreset[] = [
  { id: 'tiktok', label: 'TikTok (9:16, 1080×1920)', width: 1080, height: 1920, fps: 30, videoBitrate: '12M', audioBitrate: '192k', maxDurationSec: 600 },
  { id: 'tiktok_mobile', label: 'TikTok versão celular (9:16, ~6 Mbps)', width: 1080, height: 1920, fps: 30, videoBitrate: '6M', audioBitrate: '160k', maxDurationSec: 600 },
  { id: 'shorts', label: 'YouTube Shorts (9:16, 1080×1920)', width: 1080, height: 1920, fps: 30, videoBitrate: '12M', audioBitrate: '192k', maxDurationSec: 180 },
  { id: 'reels', label: 'Instagram Reels (9:16, 1080×1920)', width: 1080, height: 1920, fps: 30, videoBitrate: '10M', audioBitrate: '192k', maxDurationSec: 180 },
  { id: 'youtube', label: 'YouTube (16:9, 1920×1080)', width: 1920, height: 1080, fps: 30, videoBitrate: '12M', audioBitrate: '192k', maxDurationSec: null },
  { id: 'youtube_4k', label: 'YouTube 4K (16:9, 3840×2160)', width: 3840, height: 2160, fps: 30, videoBitrate: '40M', audioBitrate: '256k', maxDurationSec: null },
  { id: 'square', label: 'Quadrado (1:1, 1080×1080)', width: 1080, height: 1080, fps: 30, videoBitrate: '8M', audioBitrate: '192k', maxDurationSec: null },
  { id: 'feed45', label: 'Feed vertical (4:5, 1080×1350)', width: 1080, height: 1350, fps: 30, videoBitrate: '8M', audioBitrate: '192k', maxDurationSec: null },
];

export function getPreset(id: string): RenderPreset {
  const p = RENDER_PRESETS.find((x) => x.id === id);
  if (!p) throw new AppError('VALIDATION', `Preset de renderização desconhecido: ${id}`);
  return p;
}

export function defaultTracks(): Track[] {
  return [
    { id: newId('trk_'), kind: 'video', name: 'Vídeo 1', muted: false, clips: [] },
    { id: newId('trk_'), kind: 'text', name: 'Textos', muted: false, clips: [] },
    { id: newId('trk_'), kind: 'audio', name: 'Narração', muted: false, clips: [] },
    { id: newId('trk_'), kind: 'audio', name: 'Trilha', muted: false, clips: [] },
  ];
}

export function listCompositions(projectId: string): Composition[] {
  return findMany<Composition>(SPEC, 'WHERE project_id = ? ORDER BY updated_at DESC', projectId);
}

export function getComposition(id: string): Composition {
  const c = findById<Composition>(SPEC, id);
  if (!c) throw notFound('Composição');
  return c;
}

export function createComposition(projectId: string, title: string, presetId: string, init: Partial<Composition> = {}): Composition {
  const project = getProject(projectId);
  const preset = getPreset(presetId);
  const now = nowIso();
  const c: Composition = {
    id: newId('cmp_'),
    projectId,
    title,
    presetId,
    width: preset.width,
    height: preset.height,
    fps: preset.fps,
    background: '#000000',
    tracks: defaultTracks(),
    subtitleAssetId: null,
    styleId: project.styleId,
    ...init,
    createdAt: now,
    updatedAt: now,
  };
  validateTracks(c.tracks);
  insertObj(SPEC, c as unknown as Record<string, unknown>);
  snapshot('composition', c.id, strip(c), 'user', 'Criação');
  touchProject(projectId);
  log({ category: 'video', action: 'composition.create', source: 'user', status: 'ok', projectId, message: `Composição criada: ${title}` });
  return c;
}

function strip(c: Composition): Record<string, unknown> {
  const { id: _i, projectId: _p, createdAt: _c, updatedAt: _u, ...rest } = c;
  return rest;
}

export function validateTracks(tracks: Track[]): void {
  const ids = new Set<string>();
  for (const t of tracks) {
    for (const c of t.clips) {
      if (ids.has(c.id)) throw new AppError('VALIDATION', 'Clipe duplicado na timeline.');
      ids.add(c.id);
      if (t.kind === 'text' && !c.text) throw new AppError('VALIDATION', 'Clipes de texto precisam de conteúdo.');
      if (t.kind !== 'text' && !c.assetId) throw new AppError('VALIDATION', 'Clipes de mídia precisam de um arquivo.');
    }
  }
}

export function updateComposition(id: string, patch: Partial<Composition>, opts: { autosave: boolean; note?: string }): Composition {
  const cur = getComposition(id);
  if (patch.tracks) validateTracks(patch.tracks);
  if (patch.presetId && patch.presetId !== cur.presetId) {
    const p = getPreset(patch.presetId);
    patch = { width: p.width, height: p.height, fps: p.fps, ...patch };
  }
  updateObj(SPEC, id, { ...patch, updatedAt: nowIso() });
  const next = getComposition(id);
  snapshot('composition', id, strip(next), opts.autosave ? 'autosave' : 'user', opts.note ?? '');
  touchProject(cur.projectId);
  return next;
}

export function deleteComposition(id: string): void {
  const c = getComposition(id);
  run('DELETE FROM compositions WHERE id = ?', id);
  log({ level: 'warn', category: 'video', action: 'composition.delete', source: 'user', status: 'ok', projectId: c.projectId, message: `Composição excluída: ${c.title}` });
}

export function compositionDuration(c: Pick<Composition, 'tracks'>): number {
  let end = 0;
  for (const t of c.tracks) for (const clip of t.clips) end = Math.max(end, clip.start + clip.duration);
  return end;
}

function clip(partial: Partial<Clip> & Pick<Clip, 'start' | 'duration'>): Clip {
  return { id: newId('clp_'), assetId: null, inPoint: 0, volume: 1, fadeInMs: 0, fadeOutMs: 0, ...partial };
}

/**
 * Montagem automática: distribui as imagens ao longo da narração (ou N segundos
 * por imagem), alterna movimentos de câmera e adiciona narração, trilha e legendas.
 */
export function autoAssemble(input: {
  projectId: string;
  title: string;
  presetId: string;
  imageAssetIds: string[];
  narrationAssetId: string | null;
  musicAssetId: string | null;
  subtitleAssetId: string | null;
  secondsPerImage: number;
  styleId: string | null;
}): Composition {
  const images = input.imageAssetIds.map(getAsset);
  for (const a of images) if (a.kind !== 'image' && a.kind !== 'video') throw new AppError('VALIDATION', `"${a.title}" não é imagem nem vídeo.`);
  const narration = input.narrationAssetId ? getAsset(input.narrationAssetId) : null;
  const music = input.musicAssetId ? getAsset(input.musicAssetId) : null;
  const style = input.styleId ? getStyle(input.styleId) : null;
  const total = narration?.durationMs ?? images.length * input.secondsPerImage * 1000;
  const per = Math.max(500, Math.floor(total / images.length));
  const fxCycle: CameraFx[] = style?.data.defaultCameraFx && style.data.defaultCameraFx !== 'none'
    ? [style.data.defaultCameraFx, 'zoom_out', 'pan_right', 'zoom_in', 'pan_left']
    : ['zoom_in', 'zoom_out', 'pan_right', 'pan_left', 'pan_up'];
  const tracks = defaultTracks();
  tracks[0]!.clips = images.map((a, i) =>
    clip({
      assetId: a.id,
      start: i * per,
      duration: i === images.length - 1 ? total - i * per : per,
      fadeInMs: i === 0 ? 0 : 250,
      cameraFx: a.kind === 'image' ? pick(fxCycle, i) : 'none',
    }),
  );
  if (narration) tracks[2]!.clips = [clip({ assetId: narration.id, start: 0, duration: narration.durationMs ?? total })];
  if (music) tracks[3]!.clips = [clip({ assetId: music.id, start: 0, duration: Math.min(music.durationMs ?? total, total), volume: 0.18, fadeInMs: 500, fadeOutMs: 1500 })];
  return createComposition(input.projectId, input.title, input.presetId, {
    tracks,
    subtitleAssetId: input.subtitleAssetId,
    styleId: input.styleId,
  });
}

function pick<T>(arr: T[], i: number): T {
  return arr[i % arr.length]!;
}

export function isCameraFx(v: unknown): v is CameraFx {
  return typeof v === 'string' && (CAMERA_FX as readonly string[]).includes(v);
}
