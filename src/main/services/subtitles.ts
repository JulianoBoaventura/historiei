import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Asset } from '@shared/types';
import { AppError } from '../core/errors';
import { newId } from '../core/ids';
import { log } from '../core/logger';
import { assetPath, getAsset, projectMediaDir, registerAsset } from './assets';
import { snapshot } from './versions';
import type { WordTiming } from '../providers/audio';

export type { Cue } from '@shared/subtitle-format';
import type { Cue } from '@shared/subtitle-format';

export interface SubtitleDoc {
  format: 'historiei.subtitles.v1';
  cues: Cue[];
  words: WordTiming[];
  language: string | null;
  source: string;
}

/** Agrupa palavras em legendas curtas (estilo "palavra por palavra" com 1–3 palavras por bloco). */
export function wordsToCues(words: WordTiming[], opts: { maxWords?: number; maxChars?: number; maxGapMs?: number } = {}): Cue[] {
  const maxWords = opts.maxWords ?? 3;
  const maxChars = opts.maxChars ?? 18;
  const maxGap = opts.maxGapMs ?? 600;
  const cues: Cue[] = [];
  let cur: WordTiming[] = [];
  const push = () => {
    if (!cur.length) return;
    cues.push({ start: cur[0]!.start, end: cur[cur.length - 1]!.end, text: cur.map((w) => w.text).join(' ') });
    cur = [];
  };
  for (const w of words) {
    const text = w.text.trim();
    if (!text) continue;
    const last = cur[cur.length - 1];
    const wouldBe = [...cur.map((c) => c.text), text].join(' ');
    if (cur.length >= maxWords || wouldBe.length > maxChars || (last && w.start - last.end > maxGap)) push();
    cur.push({ ...w, text });
    if (/[.!?…]$/.test(text)) push();
  }
  push();
  // Garante que cada legenda dure até a próxima começar (sem "piscar"), com mínimo de 250 ms.
  for (let i = 0; i < cues.length; i++) {
    const next = cues[i + 1];
    const c = cues[i]!;
    if (next && next.start - c.end < 300) c.end = next.start;
    if (c.end - c.start < 250) c.end = c.start + 250;
  }
  return cues;
}

/** Agrupa em frases (para estilo "frase"). */
export function wordsToSentenceCues(words: WordTiming[], maxChars = 42): Cue[] {
  return wordsToCues(words, { maxWords: 12, maxChars, maxGapMs: 900 });
}

import { msToSrtTime, parseSrt, toSrt, toVtt } from '@shared/subtitle-format';
export { msToSrtTime, toSrt, toVtt, parseSrt };

export function readSubtitleDoc(asset: Asset): SubtitleDoc {
  if (asset.kind !== 'subtitle') throw new AppError('VALIDATION', 'O arquivo selecionado não é uma legenda.');
  const raw = readFileSync(assetPath(asset), 'utf8');
  if (asset.fileName.endsWith('.json')) {
    const doc = JSON.parse(raw) as SubtitleDoc;
    return { ...doc, cues: doc.cues ?? [], words: doc.words ?? [] };
  }
  return { format: 'historiei.subtitles.v1', cues: parseSrt(raw), words: [], language: null, source: 'import' };
}

export async function createSubtitleAsset(input: {
  projectId: string;
  title: string;
  cues: Cue[];
  words?: WordTiming[];
  language?: string | null;
  source: string;
  correlationId?: string | null;
  origin?: 'transcribed' | 'generated' | 'imported';
}): Promise<Asset> {
  const fileName = `${newId('sub_')}.json`;
  const doc: SubtitleDoc = { format: 'historiei.subtitles.v1', cues: input.cues, words: input.words ?? [], language: input.language ?? null, source: input.source };
  writeFileSync(join(projectMediaDir(input.projectId), fileName), JSON.stringify(doc));
  return registerAsset({
    projectId: input.projectId,
    fileName,
    kind: 'subtitle',
    origin: input.origin ?? 'generated',
    title: input.title,
    mime: 'application/json',
    correlationId: input.correlationId,
    skipProbe: true,
  });
}

export function saveSubtitleCues(assetId: string, cues: Cue[]): SubtitleDoc {
  const a = getAsset(assetId);
  const doc = readSubtitleDoc(a);
  snapshot('subtitle', assetId, { cues: doc.cues }, 'user', 'Antes da edição');
  const next: SubtitleDoc = { ...doc, cues: [...cues].sort((x, y) => x.start - y.start) };
  if (!a.fileName.endsWith('.json')) throw new AppError('UNSUPPORTED', 'Legendas importadas em SRT são somente leitura; crie uma cópia editável.');
  writeFileSync(assetPath(a), JSON.stringify(next));
  log({ category: 'transcription', action: 'subtitles.save', source: 'user', status: 'ok', projectId: a.projectId, message: `Legenda editada: ${a.title} (${cues.length} blocos)` });
  return next;
}

export function exportSubtitle(assetId: string, format: 'srt' | 'vtt' | 'txt'): { fileName: string; content: string } {
  const a = getAsset(assetId);
  const doc = readSubtitleDoc(a);
  const base = a.title.replace(/[^\p{L}\p{N}\- _]/gu, '').trim().replace(/\s+/g, '_') || 'legenda';
  if (format === 'srt') return { fileName: `${base}.srt`, content: toSrt(doc.cues) };
  if (format === 'vtt') return { fileName: `${base}.vtt`, content: toVtt(doc.cues) };
  return { fileName: `${base}.txt`, content: doc.cues.map((c) => c.text).join('\n') };
}
