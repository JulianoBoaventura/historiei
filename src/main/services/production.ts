import type { Job } from '@shared/types';
import { AppError } from '../core/errors';
import { enqueue } from '../core/jobs';
import { promptForLog, log } from '../core/logger';
import { getProviderDef } from '@shared/providers';
import { getImageProvider } from '../providers/image';
import { getSttProvider, getTtsProvider } from '../providers/audio';
import { assetPath, getAsset, writeGeneratedAsset } from './assets';
import { getCharacter } from './narrative';
import { getProject } from './projects';
import { getSettings } from './settings';
import { composeImagePrompt, getStyle } from './styles';
import { createSubtitleAsset, wordsToCues } from './subtitles';
import { recordUsage } from './usage';

/** Ações que podem gerar custo exigem confirmação explícita (configurável). */
export function requireCostConfirmation(confirmed: boolean, what: string, providerId: string): void {
  if (getSettings().confirmCostlyActions && !confirmed) {
    throw new AppError('CONFIRMATION_REQUIRED', `${what} usa a API de ${getProviderDef(providerId)?.label ?? providerId} e pode gerar custo na sua conta.`, {
      hint: 'Confirme para continuar. Você pode desativar esta confirmação em Configurações → Privacidade e custos.',
    });
  }
}

export function startImageGeneration(input: {
  projectId: string;
  providerId: string;
  model: string;
  prompt: string;
  negativePrompt?: string;
  size?: string;
  aspectRatio?: string;
  quality?: string;
  n: number;
  characterIds: string[];
  referenceAssetIds: string[];
  confirmCost: boolean;
  styleId?: string | null;
}): Job {
  requireCostConfirmation(input.confirmCost, 'Gerar imagens', input.providerId);
  const project = getProject(input.projectId);
  const style = (input.styleId ?? project.styleId) ? safeStyle(input.styleId ?? project.styleId!) : null;
  const chars = input.characterIds.map(getCharacter);
  const prompt = composeImagePrompt(
    input.prompt,
    chars.map((c) => c.visualPrompt || `${c.name}: ${c.appearance}`.slice(0, 200)),
    style,
  );
  const negative = [input.negativePrompt, style?.data.negativePrompt].filter(Boolean).join(', ') || undefined;
  const refIds = [...input.referenceAssetIds, ...chars.flatMap((c) => c.referenceAssetIds)].slice(0, 6);
  const refs = refIds.map(getAsset).filter((a) => a.kind === 'image').map((a) => ({ path: assetPath(a), mime: a.mime }));

  return enqueue({
    kind: 'image.generate',
    title: `Gerar ${input.n} imagem(ns) — ${input.prompt.slice(0, 50)}`,
    category: 'image',
    projectId: input.projectId,
    run: async (ctx) => {
      const provider = getImageProvider(input.providerId);
      ctx.progress(0.1, 'Enviando pedido ao provedor');
      log({
        category: 'image',
        action: 'image.request',
        status: 'started',
        projectId: input.projectId,
        correlationId: ctx.correlationId,
        message: `Pedido de imagem a ${input.providerId}/${input.model}`,
        details: { prompt: promptForLog(prompt), n: input.n, size: input.size, aspectRatio: input.aspectRatio, references: refs.length, styleId: style?.id },
      });
      const r = await provider.generate({
        model: input.model,
        prompt,
        negativePrompt: negative,
        size: input.size,
        aspectRatio: input.aspectRatio,
        quality: input.quality,
        n: input.n,
        referenceFiles: refs,
        signal: ctx.signal,
      });
      ctx.progress(0.8, 'Salvando imagens');
      const assetIds: string[] = [];
      for (const [i, img] of r.images.entries()) {
        const a = await writeGeneratedAsset({
          projectId: input.projectId,
          data: img.data,
          ext: img.ext,
          kind: 'image',
          title: `${input.prompt.slice(0, 60)}${r.images.length > 1 ? ` (${i + 1})` : ''}`,
          correlationId: ctx.correlationId,
          generation: {
            providerId: input.providerId,
            model: input.model,
            prompt,
            negativePrompt: negative,
            params: { size: input.size, aspectRatio: input.aspectRatio, quality: input.quality, styleId: style?.id ?? null, referenceAssetIds: refIds, revisedPrompt: img.revisedPrompt },
            usage: r.usage,
          },
        });
        assetIds.push(a.id);
      }
      recordUsage({
        providerId: input.providerId,
        model: input.model,
        operation: 'image.generate',
        usage: r.usage,
        units: r.images.length,
        unitLabel: 'imagens',
        projectId: input.projectId,
        correlationId: ctx.correlationId,
      });
      return { assetIds, notes: r.notes };
    },
  });
}

function safeStyle(id: string) {
  try {
    return getStyle(id);
  } catch {
    return null;
  }
}

export function startTts(input: {
  projectId: string;
  providerId: string;
  model: string;
  voice: string;
  text: string;
  speed?: number;
  instructions?: string;
  format: 'mp3' | 'wav';
  title?: string;
  confirmCost: boolean;
}): Job {
  requireCostConfirmation(input.confirmCost, 'Gerar narração', input.providerId);
  getProject(input.projectId);
  return enqueue({
    kind: 'tts.generate',
    title: `Narração — ${input.title ?? input.text.slice(0, 50)}`,
    category: 'audio',
    projectId: input.projectId,
    run: async (ctx) => {
      const provider = getTtsProvider(input.providerId);
      ctx.progress(0.1, 'Gerando narração');
      log({
        category: 'audio',
        action: 'tts.request',
        status: 'started',
        projectId: input.projectId,
        correlationId: ctx.correlationId,
        message: `Pedido de narração a ${input.providerId}/${input.model} (voz ${input.voice})`,
        details: { text: promptForLog(input.text), characters: input.text.length },
      });
      const r = await provider.synthesize({ ...input, signal: ctx.signal });
      ctx.progress(0.8, 'Salvando áudio');
      const audio = await writeGeneratedAsset({
        projectId: input.projectId,
        data: r.audio,
        ext: r.ext,
        kind: 'audio',
        title: input.title ?? `Narração — ${input.text.slice(0, 50)}`,
        correlationId: ctx.correlationId,
        generation: { providerId: input.providerId, model: input.model, prompt: input.text, params: { voice: input.voice, speed: input.speed, instructions: input.instructions } },
      });
      let subtitleAssetId: string | null = null;
      if (r.words?.length) {
        const sub = await createSubtitleAsset({
          projectId: input.projectId,
          title: `Legendas — ${audio.title}`,
          cues: wordsToCues(r.words),
          words: r.words,
          source: `${input.providerId}:${input.model}:alignment`,
          correlationId: ctx.correlationId,
        });
        subtitleAssetId = sub.id;
      }
      recordUsage({
        providerId: input.providerId,
        model: input.model,
        operation: 'tts.generate',
        units: r.characters,
        unitLabel: 'caracteres',
        projectId: input.projectId,
        correlationId: ctx.correlationId,
      });
      return { assetId: audio.id, subtitleAssetId };
    },
  });
}

export function startTranscription(input: { assetId: string; providerId: string; model: string; language?: string; confirmCost: boolean }): Job {
  requireCostConfirmation(input.confirmCost, 'Transcrever áudio', input.providerId);
  const asset = getAsset(input.assetId);
  if (asset.kind !== 'audio' && asset.kind !== 'video') throw new AppError('VALIDATION', 'Selecione um áudio ou vídeo para transcrever.');
  return enqueue({
    kind: 'stt.transcribe',
    title: `Transcrição — ${asset.title}`,
    category: 'transcription',
    projectId: asset.projectId,
    run: async (ctx) => {
      const provider = getSttProvider(input.providerId);
      ctx.progress(0.1, 'Enviando arquivo ao provedor');
      log({
        category: 'transcription',
        action: 'stt.request',
        status: 'started',
        projectId: asset.projectId,
        correlationId: ctx.correlationId,
        message: `Arquivo "${asset.title}" enviado para transcrição em ${input.providerId}/${input.model}.`,
        details: { assetId: asset.id, bytes: asset.sizeBytes },
      });
      const r = await provider.transcribe({ model: input.model, filePath: assetPath(asset), language: input.language, signal: ctx.signal });
      ctx.progress(0.85, 'Gerando legendas');
      const cues = r.words.length ? wordsToCues(r.words) : r.segments.length ? r.segments : r.text ? [{ start: 0, end: asset.durationMs ?? 5000, text: r.text }] : [];
      const sub = await createSubtitleAsset({
        projectId: asset.projectId,
        title: `Transcrição — ${asset.title}`,
        cues,
        words: r.words,
        language: r.language,
        source: `${input.providerId}:${input.model}`,
        correlationId: ctx.correlationId,
        origin: 'transcribed',
      });
      recordUsage({
        providerId: input.providerId,
        model: input.model,
        operation: 'stt.transcribe',
        units: asset.durationMs ? Math.round(asset.durationMs / 1000) : null,
        unitLabel: 'segundos',
        projectId: asset.projectId,
        correlationId: ctx.correlationId,
      });
      return { subtitleAssetId: sub.id, language: r.language, words: r.words.length, text: r.text.slice(0, 2000) };
    },
  });
}
