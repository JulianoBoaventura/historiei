import OpenAI, { toFile } from 'openai';
import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import { createReadStream, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { ModelInfo } from '@shared/types';
import { AppError } from '../../core/errors';
import { requireCredential } from '../../services/credentials';

export interface WordTiming {
  text: string;
  start: number; // ms
  end: number; // ms
}

export interface TtsRequest {
  model: string;
  voice: string;
  text: string;
  speed?: number;
  instructions?: string;
  format: 'mp3' | 'wav';
  signal?: AbortSignal;
}

export interface TtsResult {
  audio: Buffer;
  ext: 'mp3' | 'wav';
  /** Marcação de tempo por palavra, quando o provedor fornece (ElevenLabs). */
  words: WordTiming[] | null;
  characters: number;
}

export interface SttRequest {
  model: string;
  filePath: string;
  language?: string;
  signal?: AbortSignal;
}

export interface SttResult {
  text: string;
  language: string | null;
  segments: Array<{ start: number; end: number; text: string }>;
  words: WordTiming[];
  durationMs: number | null;
}

export interface Voice {
  id: string;
  label: string;
  description?: string;
  previewUrl?: string;
}

export interface TtsProvider {
  id: string;
  models(): Promise<ModelInfo[]>;
  voices(): Promise<Voice[]>;
  supportsSpeed: boolean;
  supportsInstructions: boolean;
  synthesize(req: TtsRequest): Promise<TtsResult>;
}

export interface SttProvider {
  id: string;
  models(): Promise<ModelInfo[]>;
  transcribe(req: SttRequest): Promise<SttResult>;
}

/* --------------------------------- OpenAI --------------------------------- */

/** Valores conforme os tipos do SDK oficial openai (SpeechModel / voices). */
const OPENAI_TTS_MODELS = ['gpt-4o-mini-tts', 'tts-1-hd', 'tts-1'];
const OPENAI_VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse', 'marin', 'cedar'];
const OPENAI_STT_MODELS = ['whisper-1', 'gpt-4o-transcribe', 'gpt-4o-mini-transcribe'];

function openaiTts(): TtsProvider {
  const client = new OpenAI({ apiKey: requireCredential('openai'), maxRetries: 1, timeout: 5 * 60_000 });
  return {
    id: 'openai',
    supportsSpeed: true,
    supportsInstructions: true,
    async models() {
      return OPENAI_TTS_MODELS.map((id) => ({ id, label: id }));
    },
    async voices() {
      return OPENAI_VOICES.map((id) => ({ id, label: id }));
    },
    async synthesize(req) {
      const res = await client.audio.speech.create(
        {
          model: req.model,
          voice: req.voice,
          input: req.text,
          response_format: req.format,
          ...(req.speed ? { speed: req.speed } : {}),
          ...(req.instructions && !req.model.startsWith('tts-1') ? { instructions: req.instructions } : {}),
        },
        { signal: req.signal },
      );
      const audio = Buffer.from(await res.arrayBuffer());
      return { audio, ext: req.format, words: null, characters: req.text.length };
    },
  };
}

function openaiStt(): SttProvider {
  const client = new OpenAI({ apiKey: requireCredential('openai'), maxRetries: 1, timeout: 15 * 60_000 });
  return {
    id: 'openai',
    async models() {
      return OPENAI_STT_MODELS.map((id) => ({ id, label: id === 'whisper-1' ? 'whisper-1 (com tempos por palavra)' : id }));
    },
    async transcribe(req) {
      const file = await toFile(createReadStream(req.filePath), basename(req.filePath));
      if (req.model === 'whisper-1') {
        const r = await client.audio.transcriptions.create(
          {
            model: 'whisper-1',
            file,
            response_format: 'verbose_json',
            timestamp_granularities: ['word', 'segment'],
            ...(req.language ? { language: req.language } : {}),
          },
          { signal: req.signal },
        );
        return {
          text: r.text,
          language: r.language ?? null,
          durationMs: r.duration ? Math.round(r.duration * 1000) : null,
          segments: (r.segments ?? []).map((s) => ({ start: Math.round(s.start * 1000), end: Math.round(s.end * 1000), text: s.text.trim() })),
          words: (r.words ?? []).map((w) => ({ text: w.word, start: Math.round(w.start * 1000), end: Math.round(w.end * 1000) })),
        };
      }
      const r = await client.audio.transcriptions.create(
        { model: req.model, file, response_format: 'json', ...(req.language ? { language: req.language } : {}) },
        { signal: req.signal },
      );
      return { text: r.text, language: null, durationMs: null, segments: [], words: [] };
    },
  };
}

/* ------------------------------- ElevenLabs ------------------------------- */

function elevenClient(): ElevenLabsClient {
  return new ElevenLabsClient({ apiKey: requireCredential('elevenlabs'), timeoutInSeconds: 600, maxRetries: 1 });
}

/** Converte o alinhamento por caractere da ElevenLabs em tempos por palavra. */
export function charsToWords(chars: string[], starts: number[], ends: number[]): WordTiming[] {
  const words: WordTiming[] = [];
  let cur = '';
  let s = 0;
  let e = 0;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i]!;
    if (/\s/.test(c)) {
      if (cur) words.push({ text: cur, start: Math.round(s * 1000), end: Math.round(e * 1000) });
      cur = '';
      continue;
    }
    if (!cur) s = starts[i] ?? 0;
    cur += c;
    e = ends[i] ?? s;
  }
  if (cur) words.push({ text: cur, start: Math.round(s * 1000), end: Math.round(e * 1000) });
  return words;
}

function elevenTts(): TtsProvider {
  const client = elevenClient();
  return {
    id: 'elevenlabs',
    supportsSpeed: true,
    supportsInstructions: false,
    async models() {
      const list = await client.models.list();
      return list.filter((m) => m.canDoTextToSpeech !== false).map((m) => ({ id: m.modelId, label: m.name ?? m.modelId }));
    },
    async voices() {
      const r = await client.voices.search({ pageSize: 100 });
      return r.voices.map((v) => ({ id: v.voiceId, label: v.name ?? v.voiceId, description: v.description ?? v.category ?? undefined, previewUrl: v.previewUrl ?? undefined }));
    },
    async synthesize(req) {
      const outputFormat = req.format === 'wav' ? 'pcm_44100' : 'mp3_44100_128';
      if (req.format === 'wav') throw new AppError('UNSUPPORTED', 'Para ElevenLabs use MP3 (WAV exige plano compatível).');
      const r = await client.textToSpeech.convertWithTimestamps(
        req.voice,
        {
          text: req.text,
          modelId: req.model,
          outputFormat,
          ...(req.speed ? { voiceSettings: { speed: req.speed } } : {}),
        },
        { abortSignal: req.signal },
      );
      if (!r.audioBase64) throw new AppError('PROVIDER_ERROR', 'A ElevenLabs não retornou áudio.');
      const al = r.alignment;
      const words = al ? charsToWords(al.characters, al.characterStartTimesSeconds, al.characterEndTimesSeconds) : null;
      return { audio: Buffer.from(r.audioBase64, 'base64'), ext: 'mp3', words, characters: req.text.length };
    },
  };
}

function elevenStt(): SttProvider {
  const client = elevenClient();
  return {
    id: 'elevenlabs',
    async models() {
      // Modelo documentado no SDK oficial (exemplo de speechToText.convert).
      return [{ id: 'scribe_v2', label: 'scribe_v2' }];
    },
    async transcribe(req) {
      const r = (await client.speechToText.convert(
        {
          modelId: req.model,
          file: new Blob([readFileSync(req.filePath)]),
          timestampsGranularity: 'word',
          ...(req.language ? { languageCode: req.language } : {}),
        },
        { abortSignal: req.signal },
      )) as { text?: string; languageCode?: string; words?: Array<{ text: string; start?: number; end?: number; type?: string }> };
      const words = (r.words ?? [])
        .filter((w) => w.type === undefined || w.type === 'word')
        .map((w) => ({ text: w.text, start: Math.round((w.start ?? 0) * 1000), end: Math.round((w.end ?? 0) * 1000) }));
      return { text: r.text ?? '', language: r.languageCode ?? null, segments: [], words, durationMs: null };
    },
  };
}

const tts: Record<string, () => TtsProvider> = { openai: openaiTts, elevenlabs: elevenTts };
const stt: Record<string, () => SttProvider> = { openai: openaiStt, elevenlabs: elevenStt };
let ttsOverrides: Record<string, () => TtsProvider> = {};
let sttOverrides: Record<string, () => SttProvider> = {};

export function getTtsProvider(id: string): TtsProvider {
  const f = ttsOverrides[id] ?? tts[id];
  if (!f) throw new AppError('UNSUPPORTED', `Provedor de narração não suportado: ${id}`);
  return f();
}
export function getSttProvider(id: string): SttProvider {
  const f = sttOverrides[id] ?? stt[id];
  if (!f) throw new AppError('UNSUPPORTED', `Provedor de transcrição não suportado: ${id}`);
  return f();
}
export function registerAudioProvidersForTesting(o: { tts?: Record<string, () => TtsProvider>; stt?: Record<string, () => SttProvider> } | null): void {
  ttsOverrides = o?.tts ?? {};
  sttOverrides = o?.stt ?? {};
}
