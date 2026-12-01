import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Job, ReferenceMetrics, ReferenceProfile, ReferenceVideo } from '@shared/types';
import { findById, findMany, insertObj, updateObj, type TableSpec } from '../db/mapper';
import { run } from '../db/database';
import { newId, nowIso } from '../core/ids';
import { AppError, notFound } from '../core/errors';
import { enqueue, type JobContext } from '../core/jobs';
import { getPaths } from '../core/paths';
import { log, promptForLog } from '../core/logger';
import { getChatProvider } from '../providers/ai/registry';
import type { ChatImage } from '../providers/ai/types';
import { getSttProvider } from '../providers/audio';
import { assetPath, getAsset, importFiles, mimeFor, updateAsset } from './assets';
import { probe, runFfmpegCollect } from './ffmpeg';
import { createScene, createStory, updateStory } from './narrative';
import { getProject, updateProject } from './projects';
import { requireCostConfirmation } from './production';
import { DEFAULT_TEXT_STYLE } from './settings';
import { getStyle, saveStyle } from './styles';
import { recordUsage } from './usage';
import { downloadWithYtDlp } from './ytdlp';
import { absorbSkills, getSkills, listSkills } from './skills';
import {
  ANALYSIS_SYSTEM,
  STORY_SYSTEM,
  aspectLabel,
  buildAnalysisPrompt,
  buildStoryPrompt,
  classifyReferenceUrl,
  colorStats,
  computeRhythm,
  extractJsonObject,
  finishFromColor,
  isCameraFx,
  normalizeGeneratedStory,
  normalizeProfile,
  parseSceneCuts,
  parseSilences,
  parseVtt,
  pickKeyframeTimes,
  sceneTargets,
  soundRatio,
  speechStats,
  styleCategoryFor,
  type TimedText,
} from './reference-analysis';

/**
 * Vídeos de referência: o usuário cola um link (ou importa um arquivo), o HISTORIEI
 * mede o vídeo localmente (cortes, ritmo, cor, fala) e, sob pedido e com
 * confirmação de custo, a IA extrai a "fórmula" (estética, estrutura, gancho).
 * Dessa fórmula saem um estilo visual e uma história NOVA e original.
 * É um recurso opcional e separado: o fluxo normal de histórias não depende dele.
 */

export const REFERENCE_SPEC: TableSpec = { table: 'reference_videos', json: ['meta', 'metrics', 'profile', 'storyIds', 'skillIds'] };

/** Analisa no máximo os 15 primeiros minutos (referências costumam ser vídeos curtos). */
const MAX_ANALYSIS_SEC = 900;
const MAX_DOWNLOAD_BYTES = 2 * 1024 ** 3;
const COLOR_FRAME = 24;

export function listReferences(projectId: string): ReferenceVideo[] {
  return findMany<ReferenceVideo>(REFERENCE_SPEC, 'WHERE project_id = ? ORDER BY created_at DESC', projectId);
}

export function getReference(id: string): ReferenceVideo {
  const r = findById<ReferenceVideo>(REFERENCE_SPEC, id);
  if (!r) throw notFound('Vídeo de referência');
  return r;
}

function patchReference(id: string, patch: Partial<ReferenceVideo>): ReferenceVideo {
  updateObj(REFERENCE_SPEC, id, { ...patch, updatedAt: nowIso() });
  return getReference(id);
}

export function framesDir(id: string): string {
  return join(getPaths().cache, 'references', id.replace(/[^A-Za-z0-9_]/g, ''));
}

/** Quadros-chave como data URLs (pequenos JPEG) para a tela. */
export function referenceFrames(id: string): Array<{ timeMs: number; dataUrl: string }> {
  const r = getReference(id);
  const dir = framesDir(id);
  if (!existsSync(dir)) return [];
  return (r.metrics?.keyframeTimesMs ?? [])
    .map((t, i) => ({ t, file: join(dir, `kf_${String(i).padStart(2, '0')}.jpg`) }))
    .filter((x) => existsSync(x.file))
    .map((x) => ({ timeMs: x.t, dataUrl: `data:image/jpeg;base64,${readFileSync(x.file).toString('base64')}` }));
}

export function updateReference(id: string, patch: { title?: string; transcript?: string }): ReferenceVideo {
  getReference(id);
  return patchReference(id, { ...patch, ...(patch.transcript !== undefined ? { transcriptSource: 'manual' } : {}) });
}

export function deleteReference(id: string, deleteVideo: boolean): void {
  const r = getReference(id);
  run('DELETE FROM reference_videos WHERE id = ?', id);
  rmSync(framesDir(id), { recursive: true, force: true });
  if (deleteVideo && r.assetId) {
    try {
      const a = getAsset(r.assetId);
      run('DELETE FROM assets WHERE id = ?', a.id);
      rmSync(assetPath(a), { force: true });
    } catch {
      /* já removido */
    }
  }
  log({ level: 'warn', category: 'video', action: 'reference.delete', source: 'user', status: 'ok', projectId: r.projectId, message: `Vídeo de referência excluído: ${r.title}` });
}

function newReference(projectId: string, init: Pick<ReferenceVideo, 'title' | 'sourceKind' | 'sourceUrl'>): ReferenceVideo {
  getProject(projectId);
  const now = nowIso();
  const r: ReferenceVideo = {
    id: newId('ref_'),
    projectId,
    ...init,
    assetId: null,
    status: 'importing',
    meta: null,
    metrics: null,
    transcript: '',
    transcriptSource: '',
    profile: null,
    profileModel: '',
    skillIds: [],
    storyIds: [],
    styleId: null,
    error: null,
    createdAt: now,
    updatedAt: now,
  };
  insertObj(REFERENCE_SPEC, r as unknown as Record<string, unknown>);
  return r;
}

async function failOn<T>(id: string, fn: () => Promise<T>, restoreStatus?: ReferenceVideo['status']): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const e = err as AppError;
    try {
      patchReference(id, { status: restoreStatus ?? 'failed', error: e.hint ? `${e.message} — ${e.hint}` : e.message });
    } catch {
      /* referência removida durante a tarefa */
    }
    throw err;
  }
}

/* --------------------------------- Entrada --------------------------------- */

/** Cola um link: baixa (yt-dlp ou arquivo direto), importa para a biblioteca e mede. */
export function addFromUrl(projectId: string, rawUrl: string): { reference: ReferenceVideo; job: Job } {
  let target;
  try {
    target = classifyReferenceUrl(rawUrl);
  } catch (err) {
    throw new AppError('VALIDATION', (err as Error).message);
  }
  const ref = newReference(projectId, { title: `Referência (${target.platform})`, sourceKind: 'url', sourceUrl: target.url });
  patchReference(ref.id, { meta: { platform: target.platform } });
  const job = enqueue({
    kind: 'reference.import',
    title: `Baixar referência — ${target.platform}`,
    category: 'video',
    projectId,
    run: (ctx) =>
      failOn(ref.id, async () => {
        const tmp = join(getPaths().temp, `ref_${ref.id}`);
        rmSync(tmp, { recursive: true, force: true });
        mkdirSync(tmp, { recursive: true });
        try {
          let file: string;
          let transcript: TimedText[] = [];
          let meta: ReferenceVideo['meta'] = { platform: target.platform };
          ctx.progress(0.02, 'Baixando o vídeo');
          if (target.kind === 'direct') {
            file = await downloadDirect(target.url, tmp, ctx);
          } else {
            const r = await downloadWithYtDlp(target.url, tmp, { signal: ctx.signal, onProgress: (f) => ctx.progress(0.02 + f * 0.5, 'Baixando o vídeo') });
            file = r.videoFile;
            if (r.infoFile) meta = { ...meta, ...readInfo(r.infoFile) };
            if (r.subtitleFile) transcript = parseVtt(readFileSync(r.subtitleFile, 'utf8'));
          }
          const title = meta.originalTitle ? `Referência — ${meta.originalTitle}`.slice(0, 200) : ref.title;
          const assetId = await importVideo(projectId, file, title);
          patchReference(ref.id, {
            title,
            meta,
            assetId,
            transcript: transcript.map((t) => t.text).join('\n'),
            transcriptSource: transcript.length ? 'legenda da plataforma' : '',
          });
          await measure(ref.id, ctx, transcript);
          log({ category: 'video', action: 'reference.import', status: 'ok', projectId, correlationId: ctx.correlationId, message: `Referência baixada e medida: ${title}`, details: { platform: target.platform } });
          return { referenceId: ref.id };
        } finally {
          rmSync(tmp, { recursive: true, force: true });
        }
      }),
  });
  return { reference: getReference(ref.id), job };
}

/** Alternativa ao link: um arquivo de vídeo do computador. */
export function addFromFile(projectId: string, file: string): { reference: ReferenceVideo; job: Job } {
  const info = mimeFor(file);
  if (!info || info.kind !== 'video') throw new AppError('VALIDATION', 'Selecione um arquivo de vídeo (mp4, mov, webm ou mkv).');
  if (!existsSync(file)) throw new AppError('NOT_FOUND', 'Arquivo não encontrado.');
  const name = file.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, '');
  const ref = newReference(projectId, { title: `Referência — ${name}`.slice(0, 200), sourceKind: 'file', sourceUrl: '' });
  const job = enqueue({
    kind: 'reference.import',
    title: `Medir referência — ${name}`,
    category: 'video',
    projectId,
    run: (ctx) =>
      failOn(ref.id, async () => {
        ctx.progress(0.05, 'Copiando o arquivo');
        const assetId = await importVideo(projectId, file, ref.title);
        patchReference(ref.id, { assetId });
        await measure(ref.id, ctx, []);
        return { referenceId: ref.id };
      }),
  });
  return { reference: getReference(ref.id), job };
}

async function importVideo(projectId: string, file: string, title: string): Promise<string> {
  const r = await importFiles(projectId, [file]);
  const a = r.imported[0];
  if (!a) throw new AppError('IO', `Não foi possível importar o vídeo: ${r.skipped[0]?.reason ?? 'formato não suportado'}.`);
  updateAsset(a.id, { title, tags: ['referência'] });
  return a.id;
}

function readInfo(file: string): ReferenceVideo['meta'] {
  try {
    const j = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    const s = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
    return {
      originalTitle: s(j.title, 300),
      uploader: s(j.uploader ?? j.channel, 200),
      description: s(j.description, 3000),
      platform: s(j.extractor_key, 60),
    };
  } catch {
    return {};
  }
}

async function downloadDirect(url: string, dir: string, ctx: JobContext): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, { signal: ctx.signal, redirect: 'follow' });
  } catch (err) {
    if (ctx.signal.aborted) throw new AppError('CANCELLED', 'Download cancelado.');
    throw new AppError('NETWORK', 'Não foi possível acessar o link.', { cause: err, hint: 'Confira a conexão e se o link abre no navegador.' });
  }
  if (!res.ok || !res.body) throw new AppError('NETWORK', `O servidor respondeu ${res.status} ao baixar o vídeo.`);
  const type = res.headers.get('content-type') ?? '';
  if (type && !/^video\/|application\/octet-stream/.test(type)) throw new AppError('VALIDATION', 'O link não aponta para um arquivo de vídeo.', { hint: `Tipo recebido: ${type}` });
  const total = Number(res.headers.get('content-length')) || 0;
  if (total > MAX_DOWNLOAD_BYTES) throw new AppError('VALIDATION', 'O vídeo tem mais de 2 GB.');
  const ext = (new URL(url).pathname.match(/\.(mp4|mov|webm|mkv|m4v)$/i)?.[1] ?? 'mp4').toLowerCase().replace('m4v', 'mp4');
  const file = join(dir, `video.${ext}`);
  let got = 0;
  const body = Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
  body.on('data', (d: Buffer) => {
    got += d.length;
    if (got > MAX_DOWNLOAD_BYTES) body.destroy(new AppError('VALIDATION', 'O vídeo tem mais de 2 GB.'));
    if (total) ctx.progress(0.02 + (got / total) * 0.5, 'Baixando o vídeo');
  });
  await pipeline(body, createWriteStream(file));
  return file;
}

/* --------------------------------- Medição --------------------------------- */

/** Mede o vídeo localmente com FFmpeg (sem IA, sem custo) e salva quadros-chave. */
async function measure(id: string, ctx: JobContext, transcript: TimedText[]): Promise<ReferenceMetrics> {
  const ref = getReference(id);
  if (!ref.assetId) throw new AppError('VALIDATION', 'A referência ainda não tem vídeo.');
  const file = assetPath(getAsset(ref.assetId));
  ctx.progress(0.55, 'Lendo o vídeo');
  const p = await probe(file);
  if (!p.hasVideo || !p.durationMs) throw new AppError('VALIDATION', 'O arquivo não contém uma trilha de vídeo legível.');
  const durationMs = p.durationMs;
  const capSec = String(Math.min(MAX_ANALYSIS_SEC, Math.ceil(durationMs / 1000)));
  const analyzedMs = Math.min(durationMs, MAX_ANALYSIS_SEC * 1000);

  ctx.progress(0.6, 'Detectando cortes e ritmo');
  const passArgs = ['-t', capSec, '-i', file, '-map', '0:v:0', '-vf', "scale=320:-2,select='gt(scene,0.30)',showinfo"];
  if (p.hasAudio) passArgs.push('-map', '0:a:0', '-af', 'silencedetect=noise=-35dB:d=0.35');
  passArgs.push('-f', 'null', '-');
  const pass = await runFfmpegCollect(passArgs, { signal: ctx.signal });
  const rhythm = computeRhythm(analyzedMs, parseSceneCuts(pass.stderr));
  const sound = p.hasAudio ? soundRatio(analyzedMs / 1000, parseSilences(pass.stderr, analyzedMs / 1000)) : null;

  ctx.progress(0.75, 'Medindo cores');
  const step = Math.max(0.5, analyzedMs / 1000 / 60);
  let color: ReferenceMetrics['color'] = null;
  try {
    const raw = await runFfmpegCollect(
      ['-t', capSec, '-i', file, '-map', '0:v:0', '-vf', `fps=1/${step.toFixed(3)},scale=${COLOR_FRAME}:${COLOR_FRAME}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
      { signal: ctx.signal, maxStdoutBytes: 8 * 1024 * 1024 },
    );
    color = colorStats(raw.stdout, COLOR_FRAME, COLOR_FRAME);
  } catch (err) {
    if ((err as AppError).code === 'CANCELLED') throw err;
  }

  ctx.progress(0.85, 'Extraindo quadros-chave');
  const times = pickKeyframeTimes(rhythm.shots, analyzedMs, 12);
  const dir = framesDir(id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const okTimes: number[] = [];
  for (const t of times) {
    const out = join(dir, `kf_${String(okTimes.length).padStart(2, '0')}.jpg`);
    try {
      await runFfmpegCollect(['-ss', (t / 1000).toFixed(3), '-i', file, '-frames:v', '1', '-vf', 'scale=512:-2', '-q:v', '4', out], { signal: ctx.signal, timeoutMs: 60_000 });
      if (existsSync(out) && statSync(out).size > 0) okTimes.push(t);
    } catch (err) {
      if ((err as AppError).code === 'CANCELLED') throw err;
    }
  }

  const metrics: ReferenceMetrics = {
    durationMs,
    width: p.width,
    height: p.height,
    aspectRatio: aspectLabel(p.width, p.height),
    hasAudio: p.hasAudio,
    ...rhythm,
    soundRatio: sound,
    color,
    keyframeTimesMs: okTimes,
    speech: speechStats(transcript, durationMs),
  };
  patchReference(id, { metrics, status: ref.profile ? 'analyzed' : 'ready', error: null });
  return metrics;
}

/** Refaz a medição local (ex.: após trocar o FFmpeg ou se os quadros foram apagados). */
export function remeasure(id: string): Job {
  const ref = getReference(id);
  if (!ref.assetId) throw new AppError('VALIDATION', 'A referência não tem vídeo para medir.');
  return enqueue({
    kind: 'reference.measure',
    title: `Medir referência — ${ref.title}`,
    category: 'video',
    projectId: ref.projectId,
    run: async (ctx) => {
      const m = await failOn(id, () => measure(id, ctx, []), ref.profile ? 'analyzed' : 'ready');
      // A transcrição salva não guarda tempos: preserva as estatísticas de fala já medidas.
      if (ref.metrics?.speech) patchReference(id, { metrics: { ...m, speech: ref.metrics.speech } });
      return { referenceId: id };
    },
  });
}

/* ------------------------------- Análise com IA ------------------------------- */

export function startAnalysis(input: {
  id: string;
  providerId: string;
  model: string;
  confirmCost: boolean;
  transcribe?: { providerId: string; model: string; language?: string } | null;
}): Job {
  const ref = getReference(input.id);
  if (!ref.metrics || !ref.assetId) throw new AppError('VALIDATION', 'Aguarde a medição do vídeo terminar antes de analisar com IA.');
  requireCostConfirmation(input.confirmCost, 'Analisar o vídeo com IA', input.providerId);
  if (input.transcribe) requireCostConfirmation(input.confirmCost, 'Transcrever a fala do vídeo', input.transcribe.providerId);
  const prevStatus = ref.status;
  patchReference(ref.id, { status: 'analyzing', error: null });
  return enqueue({
    kind: 'reference.analyze',
    title: `Analisar referência com IA — ${ref.title}`,
    category: 'ai',
    projectId: ref.projectId,
    run: (ctx) =>
      failOn(
        ref.id,
        async () => {
          let cur = getReference(ref.id);
          let metrics = cur.metrics!;
          if (input.transcribe && !cur.transcript) {
            ctx.progress(0.1, 'Transcrevendo a fala');
            const asset = getAsset(cur.assetId!);
            const stt = await getSttProvider(input.transcribe.providerId).transcribe({
              model: input.transcribe.model,
              filePath: assetPath(asset),
              language: input.transcribe.language,
              signal: ctx.signal,
            });
            const parts: TimedText[] = stt.words.length
              ? stt.words.map((w) => ({ start: w.start, end: w.end, text: w.text }))
              : stt.segments.length
                ? stt.segments
                : stt.text
                  ? [{ start: 0, end: metrics.durationMs, text: stt.text }]
                  : [];
            metrics = { ...metrics, speech: speechStats(parts, metrics.durationMs) };
            cur = patchReference(ref.id, { transcript: stt.text, transcriptSource: `${input.transcribe.providerId}:${input.transcribe.model}`, metrics });
            recordUsage({
              providerId: input.transcribe.providerId,
              model: input.transcribe.model,
              operation: 'reference.transcribe',
              units: Math.round(metrics.durationMs / 1000),
              unitLabel: 'segundos',
              projectId: ref.projectId,
              correlationId: ctx.correlationId,
            });
          }
          ctx.progress(0.35, 'Enviando quadros e métricas à IA');
          const frames = referenceFrames(ref.id);
          const images: ChatImage[] = frames.map((f) => ({ mime: 'image/jpeg', base64: f.dataUrl.slice(f.dataUrl.indexOf(',') + 1) }));
          const knownSkills = listSkills().map((s) => `${s.category}: ${s.name}`);
          const prompt = buildAnalysisPrompt({ title: cur.meta?.originalTitle ?? cur.title, meta: cur.meta, metrics, transcript: cur.transcript, frameCount: images.length, knownSkills });
          log({
            category: 'ai',
            action: 'reference.analyze.request',
            status: 'started',
            projectId: ref.projectId,
            correlationId: ctx.correlationId,
            message: `Análise de referência com ${input.providerId}/${input.model} (${images.length} quadros).`,
            details: { prompt: promptForLog(prompt), frames: images.length },
          });
          const r = await getChatProvider(input.providerId).chat({
            model: input.model,
            system: ANALYSIS_SYSTEM,
            messages: [{ role: 'user', content: prompt, images }],
            maxTokens: 8000,
            signal: ctx.signal,
          });
          recordUsage({ providerId: input.providerId, model: r.model, operation: 'reference.analyze', usage: r.usage, projectId: ref.projectId, correlationId: ctx.correlationId });
          const json = extractJsonObject(r.text);
          if (!json)
            throw new AppError('PROVIDER_ERROR', 'A IA não devolveu a análise no formato esperado.', {
              hint: 'Tente de novo ou escolha um modelo com suporte a imagens (visão).',
            });
          const profile = normalizeProfile(json);
          const absorbed = absorbSkills(profile.skills, { referenceId: ref.id, title: cur.meta?.originalTitle ?? cur.title });
          patchReference(ref.id, { profile, profileModel: `${input.providerId}/${r.model}`, skillIds: absorbed.ids, status: 'analyzed', error: null });
          return { referenceId: ref.id, skillsAdded: absorbed.added, skillsReinforced: absorbed.reinforced };
        },
        prevStatus === 'analyzed' ? 'analyzed' : 'ready',
      ),
  });
}

/* ------------------------------ Estilo e história ------------------------------ */

/** Cria um estilo visual a partir do perfil (estética da IA + acabamento medido). Sem custo. */
export function createStyleFromReference(id: string, applyToProject: boolean): { styleId: string } {
  const ref = getReference(id);
  const p = requireProfile(ref);
  const color = ref.metrics?.color ?? null;
  const style = saveStyle({
    name: `Ref.: ${ref.meta?.originalTitle ?? ref.title.replace(/^Referência — /, '')}`.slice(0, 120),
    category: styleCategoryFor(p.visual.medium),
    description: [p.visual.description, p.visual.lighting && `Luz: ${p.visual.lighting}`, p.visual.camera && `Câmera: ${p.visual.camera}`].filter(Boolean).join(' · ').slice(0, 2000),
    data: {
      promptSuffix: p.visual.promptSuffix,
      negativePrompt: p.visual.negativePrompt || 'text, watermark, logo, signature, blurry, low quality, deformed hands, extra fingers',
      palette: [p.visual.palette, color?.palette.length ? `(${color.palette.join(', ')})` : ''].filter(Boolean).join(' '),
      finish: finishFromColor(color),
      defaultCameraFx: isCameraFx(p.visual.cameraFx) ? p.visual.cameraFx : 'zoom_in',
      captionStyle: p.visual.captionStyle,
      textStyle: { ...DEFAULT_TEXT_STYLE },
    },
  });
  patchReference(id, { styleId: style.id });
  if (applyToProject) updateProject(ref.projectId, { styleId: style.id });
  log({ category: 'settings', action: 'reference.style', source: 'user', status: 'ok', projectId: ref.projectId, message: `Estilo criado a partir da referência: ${style.name}` });
  return { styleId: style.id };
}

function requireProfile(ref: ReferenceVideo): ReferenceProfile {
  if (!ref.profile) throw new AppError('VALIDATION', 'Analise o vídeo com IA antes.', { hint: 'Use "Analisar com IA" na referência.' });
  return ref.profile;
}

export function startStoryFromReference(input: {
  id: string;
  providerId: string;
  model: string;
  premise: string;
  title?: string;
  skillIds?: string[];
  confirmCost: boolean;
}): Job {
  const ref = getReference(input.id);
  requireProfile(ref);
  if (!ref.metrics) throw new AppError('VALIDATION', 'A referência ainda não foi medida.');
  return startStory({ ...input, projectId: ref.projectId, referenceId: ref.id });
}

/**
 * Cria uma história nova com IA a partir de uma base: um vídeo de referência
 * (fórmula + métricas), skills da biblioteca, ou os dois.
 */
export function startStory(input: {
  projectId: string;
  referenceId?: string | null;
  skillIds?: string[];
  providerId: string;
  model: string;
  premise: string;
  title?: string;
  confirmCost: boolean;
}): Job {
  getProject(input.projectId);
  const ref = input.referenceId ? getReference(input.referenceId) : null;
  const skills = getSkills(input.skillIds ?? []);
  if (!ref && !skills.length) throw new AppError('VALIDATION', 'Escolha um vídeo de referência ou ao menos uma skill.');
  if (ref) requireProfile(ref);
  requireCostConfirmation(input.confirmCost, 'Criar a história com IA', input.providerId);
  const profile = ref?.profile ?? null;
  const metrics = ref?.metrics ?? null;
  const targets = metrics ? sceneTargets(metrics.shots, 40) : [];
  const fallbackFx = profile && isCameraFx(profile.visual.cameraFx) ? profile.visual.cameraFx : 'zoom_in';
  return enqueue({
    kind: 'story.fromBase',
    title: `Nova história${ref ? ' a partir de referência' : ' com skills'} — ${input.title || input.premise.slice(0, 40) || ref?.title || ''}`,
    category: 'story',
    projectId: input.projectId,
    run: async (ctx) => {
      ctx.progress(0.1, 'Escrevendo a nova história');
      const prompt = buildStoryPrompt({ profile, metrics, premise: input.premise, title: input.title, targetsMs: targets, skills });
      const r = await getChatProvider(input.providerId).chat({ model: input.model, system: STORY_SYSTEM, messages: [{ role: 'user', content: prompt }], maxTokens: 32_000, signal: ctx.signal });
      recordUsage({ providerId: input.providerId, model: r.model, operation: 'story.fromBase', usage: r.usage, projectId: input.projectId, correlationId: ctx.correlationId });
      const json = extractJsonObject(r.text);
      if (!json) throw new AppError('PROVIDER_ERROR', 'A IA não devolveu a história no formato esperado.', { hint: 'Tente de novo ou use outro modelo.' });
      const g = normalizeGeneratedStory(json, targets, fallbackFx);
      ctx.progress(0.8, 'Salvando história e cenas');
      const story = createStory(input.projectId, input.title?.trim() || g.title);
      const base = [
        ref && metrics && `vídeo de referência "${ref.meta?.originalTitle ?? ref.title}" (${(metrics.durationMs / 1000).toFixed(0)} s, ${targets.length} cenas)`,
        skills.length && `skills: ${skills.map((s) => s.name).join(', ')}`,
      ]
        .filter(Boolean)
        .join(' · ');
      updateStory(
        story.id,
        {
          logline: g.logline,
          synopsis: g.synopsis,
          genre: g.genre,
          tone: g.tone,
          audience: g.audience,
          themes: g.themes,
          structure: `${g.structure}\n\n---\nBase técnica: ${base}.`,
          script: g.script,
          status: 'draft',
        },
        { origin: 'ai', note: ref ? 'Criada a partir de vídeo de referência' : 'Criada com skills da biblioteca' },
      );
      const styleId = ref?.styleId && safeStyleExists(ref.styleId) ? ref.styleId : null;
      for (const sc of g.scenes) {
        createScene(story.id, sc.title, {
          summary: sc.summary,
          narration: sc.narration,
          visualDescription: sc.visualDescription,
          imagePrompt: sc.imagePrompt,
          cameraFx: sc.cameraFx,
          durationMs: sc.durationMs,
          styleId,
        });
      }
      if (ref) {
        const fresh = getReference(ref.id);
        patchReference(ref.id, { storyIds: [...new Set([...(fresh.storyIds ?? []), story.id])] });
      }
      log({ category: 'story', action: 'story.fromBase', status: 'ok', projectId: input.projectId, correlationId: ctx.correlationId, message: `História criada (${base}): ${story.title}`, details: { scenes: g.scenes.length } });
      return { storyId: story.id, scenes: g.scenes.length };
    },
  });
}

function safeStyleExists(id: string): boolean {
  try {
    getStyle(id);
    return true;
  } catch {
    return false;
  }
}

/** Na inicialização: referências presas em "baixando/analisando" (app fechado no meio) voltam a um estado útil. */
export function recoverInterruptedReferences(): void {
  run("UPDATE reference_videos SET status = 'failed', error = 'Interrompido (o aplicativo foi fechado). Tente de novo.' WHERE status = 'importing'");
  run("UPDATE reference_videos SET status = CASE WHEN profile IS NULL THEN 'ready' ELSE 'analyzed' END WHERE status = 'analyzing'");
}

export function hasFrames(id: string): boolean {
  const d = framesDir(id);
  return existsSync(d) && readdirSync(d).length > 0;
}
