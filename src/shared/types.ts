/**
 * Tipos de domínio compartilhados entre processo principal e renderer.
 * Nenhum tipo aqui pode carregar segredos (chaves, tokens).
 */

export type ID = string;
export type ISODate = string;

export interface Project {
  id: ID;
  name: string;
  description: string;
  tags: string[];
  status: 'active' | 'archived';
  styleId: ID | null;
  aspectRatio: AspectRatio;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export const ASPECT_RATIOS = ['9:16', '16:9', '1:1', '4:5'] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

/** Movimentos de câmera aplicados a imagens estáticas no editor/render. */
export const CAMERA_FX = ['none', 'zoom_in', 'zoom_out', 'pan_left', 'pan_right', 'pan_up', 'pan_down', 'shake'] as const;
export type CameraFx = (typeof CAMERA_FX)[number];

export const STYLE_CATEGORIES = [
  'realista',
  'cartoon',
  'anime',
  '3d',
  'ilustracao',
  'pintura',
  'retro',
  'experimental',
  'custom',
] as const;
export type StyleCategory = (typeof STYLE_CATEGORIES)[number];

/** Preset de estilo visual: aplicado aos prompts de imagem/vídeo, legenda e acabamento. */
export interface StylePresetData {
  /** Texto adicionado ao FINAL do prompt de cada cena (a cena vem primeiro). */
  promptSuffix: string;
  negativePrompt: string;
  /** Sugestão de paleta / grade de cor (informativa e usada no prompt). */
  palette: string;
  /** Filtro de acabamento aplicado no render (FFmpeg). */
  finish: { grain: number; vignette: number; saturation: number; contrast: number; warmth: number };
  defaultCameraFx: CameraFx;
  captionStyle: 'word_by_word' | 'sentence' | 'none';
  textStyle: TextStyle;
}

export interface StylePreset {
  id: ID;
  name: string;
  category: StyleCategory;
  description: string;
  builtin: boolean;
  data: StylePresetData;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface Story {
  id: ID;
  projectId: ID;
  title: string;
  logline: string;
  synopsis: string;
  genre: string;
  tone: string;
  audience: string;
  themes: string;
  structure: string;
  script: string;
  status: 'idea' | 'draft' | 'review' | 'final';
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface Scene {
  id: ID;
  storyId: ID;
  position: number;
  title: string;
  summary: string;
  content: string;
  visualDescription: string;
  narration: string;
  characterIds: ID[];
  imagePrompt: string;
  negativePrompt: string;
  seed: number | null;
  cameraFx: CameraFx;
  styleId: ID | null;
  durationMs: number | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface Character {
  id: ID;
  projectId: ID;
  name: string;
  role: string;
  description: string;
  personality: string;
  appearance: string;
  wardrobe: string;
  notes: string;
  visualPrompt: string;
  referenceAssetIds: ID[];
  createdAt: ISODate;
  updatedAt: ISODate;
}

export const WORLD_ENTRY_KINDS = ['rule', 'fact', 'location', 'timeline', 'relationship', 'lore'] as const;
export type WorldEntryKind = (typeof WORLD_ENTRY_KINDS)[number];

export interface WorldEntry {
  id: ID;
  projectId: ID;
  kind: WorldEntryKind;
  title: string;
  content: string;
  canonical: boolean;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export const VERSIONED_ENTITIES = ['story', 'scene', 'character', 'world', 'composition', 'subtitle'] as const;
export type VersionedEntity = (typeof VERSIONED_ENTITIES)[number];

export interface VersionRecord {
  id: ID;
  entityType: VersionedEntity;
  entityId: ID;
  version: number;
  origin: 'user' | 'ai' | 'restore' | 'autosave' | 'import';
  note: string;
  snapshot: Record<string, unknown>;
  createdAt: ISODate;
}

export interface Conversation {
  id: ID;
  projectId: ID | null;
  title: string;
  providerId: string;
  model: string;
  systemPrompt: string;
  contextRefs: ContextRef[];
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface ContextRef {
  type: 'story' | 'character' | 'world' | 'project';
  id: ID;
}

export type MessageStatus = 'complete' | 'streaming' | 'error' | 'cancelled';

export interface ChatMessage {
  id: ID;
  conversationId: ID;
  role: 'user' | 'assistant';
  content: string;
  status: MessageStatus;
  providerId: string | null;
  model: string | null;
  usage: TokenUsage | null;
  error: string | null;
  createdAt: ISODate;
}

export interface TokenUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export type AssetKind = 'image' | 'audio' | 'video' | 'subtitle' | 'document' | 'other';
export type AssetOrigin = 'generated' | 'imported' | 'rendered' | 'transcribed';

export interface GenerationMeta {
  providerId: string;
  model: string;
  prompt?: string;
  negativePrompt?: string;
  params?: Record<string, unknown>;
  usage?: TokenUsage;
  /** ID de tarefa/retorno do provedor, quando houver. */
  remoteId?: string;
}

export interface Asset {
  id: ID;
  projectId: ID;
  kind: AssetKind;
  origin: AssetOrigin;
  title: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  tags: string[];
  favorite: boolean;
  generation: GenerationMeta | null;
  correlationId: string | null;
  createdAt: ISODate;
}

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'interrupted';

export interface Job {
  id: ID;
  kind: string;
  title: string;
  status: JobStatus;
  progress: number;
  message: string;
  projectId: ID | null;
  correlationId: string;
  result: Record<string, unknown> | null;
  error: string | null;
  createdAt: ISODate;
  startedAt: ISODate | null;
  finishedAt: ISODate | null;
}

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export const LOG_CATEGORIES = [
  'app',
  'project',
  'story',
  'character',
  'ai',
  'image',
  'audio',
  'transcription',
  'video',
  'render',
  'publish',
  'settings',
  'credentials',
  'backup',
  'update',
  'system',
  'security',
] as const;
export type LogCategory = (typeof LOG_CATEGORIES)[number];

export interface LogEvent {
  id: ID;
  ts: ISODate;
  level: LogLevel;
  category: LogCategory;
  /** 'user' quando originado por ação do usuário; 'system' para processos internos. */
  source: 'user' | 'system';
  action: string;
  message: string;
  projectId: ID | null;
  correlationId: string | null;
  status: 'ok' | 'error' | 'started' | 'cancelled' | 'info';
  durationMs: number | null;
  details: Record<string, unknown> | null;
}

export interface UsageRecord {
  id: ID;
  ts: ISODate;
  providerId: string;
  model: string;
  operation: string;
  inputTokens: number | null;
  outputTokens: number | null;
  units: number | null;
  unitLabel: string | null;
  /** Custo estimado em USD. Só é preenchido quando o usuário cadastrou preços — nunca inventado. */
  estimatedCostUsd: number | null;
  projectId: ID | null;
  correlationId: string | null;
}

export type PublicationStatus = 'draft' | 'scheduled' | 'processing' | 'published' | 'partial' | 'failed' | 'cancelled' | 'unknown';

export interface Publication {
  id: ID;
  projectId: ID | null;
  assetIds: ID[];
  content: string;
  title: string;
  hashtags: string[];
  targets: PublicationTarget[];
  scheduledFor: ISODate | null;
  publishNow: boolean;
  status: PublicationStatus;
  remotePostId: string | null;
  idempotencyKey: string;
  lastError: string | null;
  lastResponse: Record<string, unknown> | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface PublicationTarget {
  platform: string;
  accountId: string;
  accountLabel?: string;
}

/* ----------------------------- Editor de vídeo ----------------------------- */

export type TrackKind = 'video' | 'audio' | 'text';

export interface TextStyle {
  fontFamily: string;
  fontSize: number;
  color: string;
  outlineColor: string;
  outlineWidth: number;
  shadow: boolean;
  align: 'left' | 'center' | 'right';
  position: 'top' | 'middle' | 'bottom';
  /** Cor de destaque para números e palavras entre *asteriscos* nas legendas. */
  highlightColor?: string;
  uppercase?: boolean;
}

export interface Clip {
  id: ID;
  /** Asset de mídia (imagem, vídeo, áudio). Ausente para clipes de texto. */
  assetId: ID | null;
  text?: string;
  textStyle?: TextStyle;
  /** Início na timeline (ms). */
  start: number;
  /** Duração na timeline (ms). */
  duration: number;
  /** Deslocamento dentro da mídia de origem (ms) — usado para aparar. */
  inPoint: number;
  volume: number;
  fadeInMs: number;
  fadeOutMs: number;
  /** Movimento de câmera aplicado a imagens estáticas. */
  cameraFx?: CameraFx;
}

export interface Track {
  id: ID;
  kind: TrackKind;
  name: string;
  muted: boolean;
  clips: Clip[];
}

export interface Composition {
  id: ID;
  projectId: ID;
  title: string;
  presetId: string;
  width: number;
  height: number;
  fps: number;
  background: string;
  tracks: Track[];
  subtitleAssetId: ID | null;
  styleId: ID | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface RenderPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  fps: number;
  videoBitrate: string;
  audioBitrate: string;
  maxDurationSec: number | null;
}

/* --------------------------------- Saúde --------------------------------- */

export type HealthState = 'ok' | 'warn' | 'error' | 'unknown' | 'not_configured';

export interface HealthCheck {
  id: string;
  label: string;
  state: HealthState;
  detail: string;
  recommendation?: string;
}

export interface HealthReport {
  appVersion: string;
  electronVersion: string;
  nodeVersion: string;
  platform: string;
  dataDir: string;
  generatedAt: ISODate;
  checks: HealthCheck[];
}

/* ------------------------------ Configurações ------------------------------ */

export type ThemeMode = 'dark' | 'light' | 'system';
export type Locale = 'pt-BR' | 'en' | 'es';
export type UpdateChannel = 'stable' | 'beta' | 'development';

export type HwVideoEncoder = 'nvenc' | 'qsv' | 'amf';
export type VideoEncoderChoice = 'auto' | 'cpu' | HwVideoEncoder;
export type CpuEncoderPreset = 'medium' | 'fast' | 'veryfast';

export interface AppSettings {
  onboardingCompleted: boolean;
  theme: ThemeMode;
  accentColor: string;
  fontFamily: string;
  fontScale: number;
  locale: Locale;
  reduceMotion: boolean;
  confirmCostlyActions: boolean;
  confirmPublishing: boolean;
  logPrompts: 'full' | 'truncated' | 'none';
  logRetentionDays: number;
  defaultChatProvider: string;
  defaultChatModel: string;
  ffmpegPath: string;
  ffprobePath: string;
  /** Caminho opcional do yt-dlp (baixar vídeos de referência por link). Vazio = embutido ou PATH. */
  ytDlpPath: string;
  /** Navegador de onde o yt-dlp lê os cookies (Instagram/TikTok costumam exigir login). Vazio = não usar. */
  ytDlpCookiesBrowser: '' | 'firefox' | 'edge' | 'chrome' | 'brave' | 'opera';
  maxConcurrentJobs: number;
  /** Codificação de vídeo no render: 'auto' usa a GPU (NVENC/QSV/AMF) quando disponível. */
  render: {
    encoder: VideoEncoderChoice;
    cpuPreset: CpuEncoderPreset;
  };
  backup: {
    autoEnabled: boolean;
    intervalHours: number;
    retention: number;
    directory: string;
    includeMedia: boolean;
  };
  updates: {
    channel: UpdateChannel;
    autoCheck: boolean;
    autoDownload: boolean;
  };
  /** Preços cadastrados pelo usuário, por "provedor:modelo", em USD por 1M tokens. */
  pricing: Record<string, { inputPerMTok: number; outputPerMTok: number }>;
  editor: {
    defaultPreset: string;
    autosaveSeconds: number;
    defaultTextStyle: TextStyle;
  };
}

export interface ProviderStatus {
  id: string;
  label: string;
  kind: ProviderCapability[];
  configured: boolean;
  lastTest: { ok: boolean; at: ISODate; message: string } | null;
  docsUrl: string;
  keyUrl: string;
  notes: string;
}

export type ProviderCapability = 'chat' | 'image' | 'tts' | 'stt' | 'video' | 'publish';

export interface ModelInfo {
  id: string;
  label: string;
  capabilities?: string[];
}

export interface UpdateState {
  status: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error' | 'disabled';
  currentVersion: string;
  availableVersion: string | null;
  progress: number | null;
  message: string;
  releaseNotes: string | null;
}

/* ------------------------- Vídeos de referência ------------------------- */

export type ReferenceSourceKind = 'url' | 'file';
export type ReferenceStatus = 'importing' | 'ready' | 'analyzing' | 'analyzed' | 'failed';

/** Métricas medidas localmente com FFmpeg (sem IA, sem custo). */
export interface ReferenceMetrics {
  durationMs: number;
  width: number | null;
  height: number | null;
  aspectRatio: string;
  hasAudio: boolean;
  shots: Array<{ startMs: number; endMs: number }>;
  shotCount: number;
  avgShotMs: number;
  medianShotMs: number;
  minShotMs: number;
  maxShotMs: number;
  cutsPerMinute: number;
  /** Cortes nos primeiros 3 segundos (intensidade do gancho visual). */
  hookCuts: number;
  firstCutMs: number | null;
  /** Cortes por décimo do vídeo (curva de ritmo, 10 valores). */
  pacingCurve: number[];
  /** Fração do áudio com som (fala/música) — 1 = som contínuo. */
  soundRatio: number | null;
  color: {
    palette: string[];
    brightness: number;
    saturation: number;
    contrast: number;
    warmth: number;
    /** Queda de brilho do centro para as bordas (0 = nenhuma). */
    vignette: number;
  } | null;
  /** Instantes (ms) dos quadros-chave extraídos. */
  keyframeTimesMs: number[];
  speech: { words: number; wordsPerMinute: number; hookText: string } | null;
}

/** Perfil criativo produzido pela IA a partir dos quadros, métricas e transcrição. */
export interface ReferenceProfile {
  summary: string;
  format: { genre: string; tone: string; audience: string; narrativeMode: string; language: string };
  visual: {
    medium: string;
    description: string;
    promptSuffix: string;
    negativePrompt: string;
    palette: string;
    lighting: string;
    camera: string;
    composition: string;
    onScreenText: string;
    captionStyle: 'word_by_word' | 'sentence' | 'none';
    cameraFx: string;
  };
  structure: {
    hook: { description: string; technique: string; durationSec: number };
    beats: Array<{ name: string; startSec: number; endSec: number; purpose: string }>;
    ending: { description: string; loopsToStart: boolean };
  };
  pacing: string;
  audio: { voice: string; music: string; sfx: string };
  retentionTechniques: string[];
  /** Elementos próprios do vídeo original que NÃO devem ser copiados. */
  doNotCopy: string[];
  /** Técnicas reutilizáveis sugeridas pela IA (vão para a biblioteca de skills). */
  skills: SkillDraft[];
}

/* ------------------------------ Biblioteca de skills ------------------------------ */

export const SKILL_CATEGORIES = ['audio', 'animacao', 'design'] as const;
export type SkillCategory = (typeof SKILL_CATEGORIES)[number];

/** Técnica reutilizável (o "como fazer"), sem conteúdo do vídeo de origem. */
export interface SkillDraft {
  category: SkillCategory;
  name: string;
  description: string;
  /** Como aplicar a técnica — entra nos pedidos de roteiro/estilo. */
  instructions: string;
  /** Trecho de prompt de imagem em inglês (animação/design), opcional. */
  promptHint: string;
  tags: string[];
}

export interface Skill extends SkillDraft {
  id: ID;
  key: string;
  /** Vídeos de referência em que a técnica apareceu. */
  examples: Array<{ referenceId: ID; title: string; note: string; at: ISODate }>;
  /** Quantas vezes a técnica foi observada/somada. */
  uses: number;
  favorite: boolean;
  origin: 'ai' | 'user';
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface ReferenceVideo {
  id: ID;
  projectId: ID;
  title: string;
  sourceKind: ReferenceSourceKind;
  sourceUrl: string;
  assetId: ID | null;
  status: ReferenceStatus;
  meta: { platform?: string; uploader?: string; description?: string; originalTitle?: string } | null;
  metrics: ReferenceMetrics | null;
  transcript: string;
  transcriptSource: string;
  profile: ReferenceProfile | null;
  profileModel: string;
  /** Skills da biblioteca que esta análise criou ou reforçou. */
  skillIds: ID[];
  storyIds: ID[];
  styleId: ID | null;
  error: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}
