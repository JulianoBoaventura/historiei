/**
 * Contrato IPC do HISTORIEI.
 *
 * Toda chamada do renderer para o processo principal passa por um único canal
 * (`historiei:invoke`) com o nome da operação + payload. O payload é validado
 * com o schema Zod correspondente no processo principal ANTES de chegar ao
 * serviço. Operações fora desta lista são recusadas.
 */
import { z } from 'zod';
import {
  ASPECT_RATIOS,
  CAMERA_FX,
  LOG_CATEGORIES,
  LOG_LEVELS,
  SKILL_CATEGORIES,
  STYLE_CATEGORIES,
  VERSIONED_ENTITIES,
  WORLD_ENTRY_KINDS,
} from './types';

const id = z.string().min(1).max(64);
const shortText = z.string().max(500);
const longText = z.string().max(2_000_000);
const tags = z.array(z.string().max(60)).max(50);

const projectInput = z.object({
  name: z.string().trim().min(1, 'Informe um nome').max(200),
  description: z.string().max(10_000).default(''),
  tags: tags.default([]),
  styleId: z.string().max(64).nullable().default(null),
  aspectRatio: z.enum(ASPECT_RATIOS).default('9:16'),
});

const projectPatch = z
  .object({
    name: z.string().trim().min(1, 'Informe um nome').max(200),
    description: z.string().max(10_000),
    tags,
    styleId: z.string().max(64).nullable(),
    aspectRatio: z.enum(ASPECT_RATIOS),
  })
  .partial();

const storyPatch = z
  .object({
    title: z.string().trim().min(1).max(300),
    logline: z.string().max(2000),
    synopsis: z.string().max(50_000),
    genre: shortText,
    tone: shortText,
    audience: shortText,
    themes: z.string().max(5000),
    structure: z.string().max(200_000),
    script: longText,
    status: z.enum(['idea', 'draft', 'review', 'final']),
  })
  .partial();

const scenePatch = z
  .object({
    title: z.string().max(300),
    summary: z.string().max(20_000),
    content: z.string().max(500_000),
    visualDescription: z.string().max(20_000),
    narration: z.string().max(100_000),
    characterIds: z.array(id).max(200),
    imagePrompt: z.string().max(32_000),
    negativePrompt: z.string().max(10_000),
    seed: z.number().int().min(0).max(4_294_967_295).nullable(),
    cameraFx: z.enum(CAMERA_FX),
    styleId: id.nullable(),
    durationMs: z.number().int().min(0).max(3_600_000).nullable(),
  })
  .partial();

const characterPatch = z
  .object({
    name: z.string().trim().min(1).max(200),
    role: shortText,
    description: z.string().max(20_000),
    personality: z.string().max(20_000),
    appearance: z.string().max(20_000),
    wardrobe: z.string().max(20_000),
    notes: z.string().max(50_000),
    visualPrompt: z.string().max(10_000),
    referenceAssetIds: z.array(id).max(50),
  })
  .partial();

const worldPatch = z
  .object({
    kind: z.enum(WORLD_ENTRY_KINDS),
    title: z.string().trim().min(1).max(300),
    content: z.string().max(100_000),
    canonical: z.boolean(),
  })
  .partial();

const contextRef = z.object({ type: z.enum(['story', 'character', 'world', 'project']), id });

const textStyle = z.object({
  fontFamily: z.string().max(100),
  fontSize: z.number().min(8).max(400),
  color: z.string().max(30),
  outlineColor: z.string().max(30),
  outlineWidth: z.number().min(0).max(20),
  shadow: z.boolean(),
  align: z.enum(['left', 'center', 'right']),
  position: z.enum(['top', 'middle', 'bottom']),
  highlightColor: z.string().max(30).optional(),
  uppercase: z.boolean().optional(),
});

const styleData = z.object({
  promptSuffix: z.string().max(4000),
  negativePrompt: z.string().max(4000),
  palette: z.string().max(1000),
  finish: z.object({
    grain: z.number().min(0).max(1),
    vignette: z.number().min(0).max(1),
    saturation: z.number().min(0).max(3),
    contrast: z.number().min(0).max(3),
    warmth: z.number().min(-1).max(1),
  }),
  defaultCameraFx: z.enum(CAMERA_FX),
  captionStyle: z.enum(['word_by_word', 'sentence', 'none']),
  textStyle,
});

const clip = z.object({
  id,
  assetId: id.nullable(),
  text: z.string().max(5000).optional(),
  textStyle: textStyle.optional(),
  start: z.number().min(0).max(24 * 3600_000),
  duration: z.number().min(1).max(24 * 3600_000),
  inPoint: z.number().min(0).max(24 * 3600_000),
  volume: z.number().min(0).max(4),
  fadeInMs: z.number().min(0).max(60_000),
  fadeOutMs: z.number().min(0).max(60_000),
  cameraFx: z.enum(CAMERA_FX).optional(),
});

const track = z.object({
  id,
  kind: z.enum(['video', 'audio', 'text']),
  name: z.string().max(100),
  muted: z.boolean(),
  clips: z.array(clip).max(2000),
});

const compositionPatch = z
  .object({
    title: z.string().trim().min(1).max(300),
    presetId: z.string().max(60),
    width: z.number().int().min(16).max(7680),
    height: z.number().int().min(16).max(7680),
    fps: z.number().int().min(1).max(120),
    background: z.string().max(30),
    tracks: z.array(track).max(50),
    subtitleAssetId: id.nullable(),
    styleId: id.nullable(),
  })
  .partial();

const cue = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  text: z.string().max(5000),
});

const logFilters = z.object({
  from: z.string().max(40).optional(),
  to: z.string().max(40).optional(),
  levels: z.array(z.enum(LOG_LEVELS)).optional(),
  categories: z.array(z.enum(LOG_CATEGORIES)).optional(),
  projectId: id.optional(),
  status: z.string().max(20).optional(),
  correlationId: z.string().max(80).optional(),
  search: z.string().max(500).optional(),
  limit: z.number().int().min(1).max(5000).default(300),
  offset: z.number().int().min(0).default(0),
});

const empty = z.object({}).strict().optional();

export const ipcContract = {
  /* App */
  'app.info': empty,
  'app.openExternal': z.object({ url: z.string().url().max(2000) }),
  'app.revealDataDir': empty,
  'app.pickFiles': z.object({
    title: z.string().max(200).optional(),
    kind: z.enum(['image', 'audio', 'video', 'media', 'any']).default('any'),
    multiple: z.boolean().default(true),
  }),
  'app.pickDirectory': z.object({ title: z.string().max(200).optional() }),

  /* Settings */
  'settings.get': empty,
  'settings.update': z.object({ patch: z.record(z.string(), z.unknown()) }),

  /* Credenciais (somente escrita / status — o segredo nunca volta ao renderer) */
  'credentials.status': empty,
  'credentials.set': z.object({
    providerId: z.string().max(40),
    fields: z.record(z.string().max(40), z.string().max(4000)),
  }),
  'credentials.remove': z.object({ providerId: z.string().max(40) }),
  'credentials.test': z.object({ providerId: z.string().max(40) }),

  /* Projetos */
  'projects.list': z.object({ includeArchived: z.boolean().default(false) }),
  'projects.get': z.object({ id }),
  'projects.create': projectInput,
  'projects.update': z.object({ id, patch: projectPatch }),
  'projects.archive': z.object({ id }),
  'projects.restore': z.object({ id }),
  'projects.delete': z.object({ id, confirmName: z.string().max(200) }),
  'projects.duplicate': z.object({ id }),

  /* Histórias e cenas */
  'stories.list': z.object({ projectId: id }),
  'stories.get': z.object({ id }),
  'stories.create': z.object({ projectId: id, title: z.string().trim().min(1).max(300) }),
  'stories.update': z.object({ id, patch: storyPatch, versionNote: z.string().max(300).optional() }),
  'stories.delete': z.object({ id }),
  'stories.export': z.object({ id, format: z.enum(['md', 'txt', 'fountain', 'json']) }),
  'scenes.list': z.object({ storyId: id }),
  'scenes.create': z.object({ storyId: id, title: z.string().max(300).default('Nova cena') }),
  'scenes.update': z.object({ id, patch: scenePatch, versionNote: z.string().max(300).optional() }),
  'scenes.delete': z.object({ id }),
  'scenes.bulkCreate': z.object({
    storyId: id,
    scenes: z
      .array(
        z.object({
          title: z.string().max(300),
          summary: z.string().max(20_000).default(''),
          narration: z.string().max(100_000).default(''),
          visualDescription: z.string().max(20_000).default(''),
          imagePrompt: z.string().max(32_000).default(''),
          cameraFx: z.enum(CAMERA_FX).default('none'),
        }),
      )
      .min(1)
      .max(300),
  }),
  'scenes.reorder': z.object({ storyId: id, orderedIds: z.array(id).max(5000) }),

  /* Personagens e universo */
  'characters.list': z.object({ projectId: id }),
  'characters.create': z.object({ projectId: id, name: z.string().trim().min(1).max(200) }),
  'characters.update': z.object({ id, patch: characterPatch, versionNote: z.string().max(300).optional() }),
  'characters.delete': z.object({ id }),
  'world.list': z.object({ projectId: id }),
  'world.create': z.object({
    projectId: id,
    kind: z.enum(WORLD_ENTRY_KINDS),
    title: z.string().trim().min(1).max(300),
  }),
  'world.update': z.object({ id, patch: worldPatch }),
  'world.delete': z.object({ id }),

  /* Estilos visuais */
  'styles.list': empty,
  'styles.save': z.object({
    id: id.optional(),
    name: z.string().trim().min(1).max(120),
    category: z.enum(STYLE_CATEGORIES),
    description: z.string().max(2000).default(''),
    data: styleData,
  }),
  'styles.duplicate': z.object({ id }),
  'styles.delete': z.object({ id }),
  'styles.export': z.object({ ids: z.array(id).min(1).max(200) }),
  'styles.import': empty,

  /* Vídeos de referência (opcional: base técnica para uma história nova) */
  'references.list': z.object({ projectId: id }),
  'references.get': z.object({ id }),
  'references.addUrl': z.object({ projectId: id, url: z.string().trim().min(8, 'Cole o link do vídeo').max(2000) }),
  'references.addFile': z.object({ projectId: id }),
  'references.update': z.object({ id, patch: z.object({ title: z.string().trim().min(1).max(300), transcript: z.string().max(200_000) }).partial() }),
  'references.delete': z.object({ id, deleteVideo: z.boolean().default(false) }),
  'references.remeasure': z.object({ id }),
  'references.analyze': z.object({
    id,
    providerId: z.string().max(40),
    model: z.string().min(1, 'Escolha um modelo').max(200),
    confirmCost: z.boolean().default(false),
    transcribe: z.object({ providerId: z.string().max(40), model: z.string().min(1).max(200), language: z.string().max(10).optional() }).nullable().default(null),
  }),
  'references.createStyle': z.object({ id, applyToProject: z.boolean().default(false) }),
  'references.createStory': z.object({
    id,
    providerId: z.string().max(40),
    model: z.string().min(1, 'Escolha um modelo').max(200),
    premise: z.string().max(20_000).default(''),
    title: z.string().max(300).optional(),
    skillIds: z.array(id).max(60).default([]),
    confirmCost: z.boolean().default(false),
  }),
  'references.tools': empty,

  /* Biblioteca de skills (áudio, animação, design gráfico) */
  'skills.list': z.object({ category: z.enum(SKILL_CATEGORIES).optional(), search: z.string().max(200).optional() }),
  'skills.save': z.object({
    id: id.optional(),
    category: z.enum(SKILL_CATEGORIES),
    name: z.string().trim().min(1, 'Dê um nome à skill').max(120),
    description: z.string().max(2000).default(''),
    instructions: z.string().max(4000).default(''),
    promptHint: z.string().max(1000).default(''),
    tags: z.array(z.string().max(40)).max(20).default([]),
  }),
  'skills.favorite': z.object({ id, favorite: z.boolean() }),
  'skills.delete': z.object({ id }),
  'skills.createStyle': z.object({ ids: z.array(id).min(1).max(60), name: z.string().trim().min(1).max(120), projectId: id.nullable().default(null) }),
  'skills.createStory': z.object({
    projectId: id,
    skillIds: z.array(id).max(60).default([]),
    referenceId: id.nullable().default(null),
    providerId: z.string().max(40),
    model: z.string().min(1, 'Escolha um modelo').max(200),
    premise: z.string().max(20_000).default(''),
    title: z.string().max(300).optional(),
    confirmCost: z.boolean().default(false),
  }),
  'skills.export': z.object({ ids: z.array(id).max(5000).default([]) }),
  'skills.import': empty,

  /* Versionamento */
  'versions.list': z.object({ entityType: z.enum(VERSIONED_ENTITIES), entityId: id }),
  'versions.restore': z.object({ id, confirm: z.literal(true) }),

  /* IA */
  'ai.providers': empty,
  'ai.models': z.object({ providerId: z.string().max(40), refresh: z.boolean().default(false) }),
  'ai.assist': z.object({
    providerId: z.string().max(40),
    model: z.string().max(200),
    task: z.enum([
      'logline',
      'synopsis',
      'structure',
      'script',
      'scenes',
      'dialogue',
      'narration',
      'rewrite',
      'variations',
      'continuity',
      'character',
      'visual_prompt',
      'shorten',
      'hook_loop',
      'caption_post',
      'free',
    ]),
    projectId: id.nullable(),
    input: z.string().max(200_000),
    instructions: z.string().max(20_000).default(''),
    contextRefs: z.array(contextRef).max(100).default([]),
  }),

  /* Chat */
  'chat.conversations.list': z.object({ projectId: id.nullable().optional() }),
  'chat.conversations.create': z.object({
    projectId: id.nullable(),
    title: z.string().max(300).default('Nova conversa'),
    providerId: z.string().max(40),
    model: z.string().max(200),
  }),
  'chat.conversations.update': z.object({
    id,
    patch: z
      .object({
        title: z.string().max(300),
        providerId: z.string().max(40),
        model: z.string().max(200),
        systemPrompt: z.string().max(50_000),
        contextRefs: z.array(contextRef).max(100),
        projectId: id.nullable(),
      })
      .partial(),
  }),
  'chat.conversations.delete': z.object({ id }),
  'chat.messages.list': z.object({ conversationId: id }),
  'chat.send': z.object({
    conversationId: id,
    content: z.string().min(1).max(500_000),
    attachments: z.array(id).max(10).default([]),
    params: z
      .object({
        maxTokens: z.number().int().min(1).max(128_000).optional(),
        effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).optional(),
        temperature: z.number().min(0).max(2).optional(),
      })
      .default({}),
  }),
  'chat.regenerate': z.object({ conversationId: id }),
  'chat.editAndResend': z.object({ messageId: id, content: z.string().min(1).max(500_000) }),
  'chat.cancel': z.object({ messageId: id }),
  'chat.export': z.object({ conversationId: id, format: z.enum(['md', 'json']) }),
  'chat.saveToStory': z.object({ messageId: id, storyId: id, field: z.enum(['script', 'synopsis', 'structure']) }),

  /* Mídia e biblioteca */
  'assets.list': z.object({
    projectId: id.optional(),
    kind: z.enum(['image', 'audio', 'video', 'subtitle', 'document', 'other']).optional(),
    search: z.string().max(200).optional(),
  }),
  'assets.import': z.object({ projectId: id, kind: z.enum(['image', 'audio', 'video', 'media', 'any']).default('media') }),
  'assets.update': z.object({
    id,
    patch: z.object({ title: z.string().max(300), tags, favorite: z.boolean() }).partial(),
  }),
  'assets.delete': z.object({ id }),
  'assets.reveal': z.object({ id }),
  'assets.exportCopy': z.object({ id }),

  /* Imagens */
  'images.generate': z.object({
    projectId: id,
    providerId: z.string().max(40),
    model: z.string().max(200),
    prompt: z.string().trim().min(1).max(32_000),
    negativePrompt: z.string().max(10_000).optional(),
    size: z.string().max(20).optional(),
    aspectRatio: z.string().max(10).optional(),
    quality: z.string().max(20).optional(),
    n: z.number().int().min(1).max(4).default(1),
    characterIds: z.array(id).max(10).default([]),
    referenceAssetIds: z.array(id).max(10).default([]),
    styleId: id.nullable().optional(),
    confirmCost: z.boolean().default(false),
  }),
  'images.models': z.object({ providerId: z.string().max(40) }),

  /* Áudio */
  'tts.voices': z.object({ providerId: z.string().max(40) }),
  'tts.generate': z.object({
    projectId: id,
    providerId: z.string().max(40),
    model: z.string().max(200),
    voice: z.string().max(200),
    text: z.string().trim().min(1).max(40_000),
    speed: z.number().min(0.25).max(4).optional(),
    instructions: z.string().max(4000).optional(),
    format: z.enum(['mp3', 'wav']).default('mp3'),
    title: z.string().max(300).optional(),
    confirmCost: z.boolean().default(false),
  }),
  'stt.models': z.object({ providerId: z.string().max(40) }),
  'stt.transcribe': z.object({
    assetId: id,
    providerId: z.string().max(40),
    model: z.string().max(200),
    language: z.string().max(10).optional(),
    confirmCost: z.boolean().default(false),
  }),
  'subtitles.get': z.object({ assetId: id }),
  'subtitles.save': z.object({ assetId: id, cues: z.array(cue).max(20_000) }),
  'subtitles.create': z.object({ projectId: id, title: z.string().max(300), cues: z.array(cue).max(20_000) }),
  'subtitles.export': z.object({ assetId: id, format: z.enum(['srt', 'vtt', 'txt']) }),

  /* Editor de vídeo */
  'compositions.list': z.object({ projectId: id }),
  'compositions.get': z.object({ id }),
  'compositions.create': z.object({ projectId: id, title: z.string().max(300), presetId: z.string().max(60) }),
  'compositions.update': z.object({ id, patch: compositionPatch, autosave: z.boolean().default(false) }),
  'compositions.delete': z.object({ id }),
  'compositions.autoAssemble': z.object({
    projectId: id,
    title: z.string().trim().min(1).max(300),
    presetId: z.string().max(60),
    imageAssetIds: z.array(id).min(1).max(500),
    narrationAssetId: id.nullable().default(null),
    musicAssetId: id.nullable().default(null),
    subtitleAssetId: id.nullable().default(null),
    secondsPerImage: z.number().min(0.5).max(60).default(4),
    styleId: id.nullable().default(null),
  }),
  'render.presets': empty,
  'render.start': z.object({
    compositionId: id,
    presetId: z.string().max(60).optional(),
    loudnessNormalize: z.boolean().default(true),
    alsoMobileVersion: z.boolean().default(false),
    makeCover: z.boolean().default(true),
  }),

  /* Tarefas */
  'jobs.list': z.object({ activeOnly: z.boolean().default(false), limit: z.number().int().min(1).max(500).default(50) }),
  'jobs.cancel': z.object({ id }),

  /* Publicação (Zernio) */
  'zernio.accounts': z.object({ refresh: z.boolean().default(false) }),
  'publications.list': z.object({ projectId: id.optional() }),
  'publications.saveDraft': z.object({
    id: id.optional(),
    projectId: id.nullable(),
    assetIds: z.array(id).max(10),
    title: z.string().max(300),
    content: z.string().max(20_000),
    hashtags: z.array(z.string().max(100)).max(60),
    targets: z
      .array(z.object({ platform: z.string().max(40), accountId: z.string().max(200), accountLabel: z.string().max(200).optional() }))
      .max(20),
    scheduledFor: z.string().max(40).nullable(),
    publishNow: z.boolean(),
  }),
  'publications.submit': z.object({ id, confirm: z.literal(true) }),
  'publications.refresh': z.object({ id }),
  'publications.cancel': z.object({ id, confirm: z.literal(true) }),
  'publications.delete': z.object({ id }),

  /* Logs, uso e diagnóstico */
  'logs.query': logFilters,
  'logs.export': z.object({ format: z.enum(['json', 'csv']), filters: logFilters }),
  'logs.diagnostics': empty,
  'logs.purge': z.object({ olderThanDays: z.number().int().min(1).max(3650) }),
  'usage.summary': z.object({ projectId: id.optional(), sinceDays: z.number().int().min(1).max(3650).default(30) }),

  /* Saúde, backup, atualização, busca e dashboard */
  'health.report': z.object({ testConnections: z.boolean().default(false) }),
  'backup.list': empty,
  'backup.create': z.object({ includeMedia: z.boolean().optional() }),
  'backup.verify': z.object({ file: z.string().max(4000) }),
  'backup.restore': z.object({ file: z.string().max(4000), confirm: z.literal(true) }),
  'backup.pickFile': empty,
  'updates.state': empty,
  'updates.check': empty,
  'updates.download': empty,
  'updates.install': empty,
  'search.global': z.object({ q: z.string().trim().min(1).max(200) }),
  'dashboard.summary': empty,
} as const;

export type IpcChannel = keyof typeof ipcContract;
export type IpcInput<C extends IpcChannel> = z.input<(typeof ipcContract)[C]>;
export type IpcParsed<C extends IpcChannel> = z.output<(typeof ipcContract)[C]>;

export { IPC_EVENTS, INVOKE_CHANNEL, type IpcEvent } from './ipc-constants';

export interface IpcErrorShape {
  code: string;
  message: string;
  /** Dica de correção legível pelo usuário. */
  hint?: string;
  correlationId?: string;
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcErrorShape };
