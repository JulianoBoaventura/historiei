import type { BrowserWindow } from 'electron';
import { app, dialog, shell } from 'electron';
import { writeFileSync } from 'node:fs';
import type { IpcChannel, IpcParsed } from '@shared/ipc';
import { AppError } from '../core/errors';
import { getPaths } from '../core/paths';
import { log } from '../core/logger';
import { tx } from '../db/database';
import { cancelJob, listJobs, setJobConcurrency } from '../core/jobs';
import * as settings from '../services/settings';
import * as creds from '../services/credentials';
import * as projects from '../services/projects';
import * as narrative from '../services/narrative';
import * as versions from '../services/versions';
import { restoreVersion } from '../services/restore';
import * as styles from '../services/styles';
import * as chat from '../services/chat';
import { runAssist } from '../services/assist';
import * as providers from '../services/providers';
import * as assets from '../services/assets';
import * as production from '../services/production';
import * as subtitles from '../services/subtitles';
import * as compositions from '../services/compositions';
import { startRender } from '../services/render';
import * as publishing from '../services/publishing';
import * as logs from '../services/logs';
import { usageSummary } from '../services/usage';
import { healthReport } from '../services/health';
import * as backup from '../services/backup';
import * as updater from '../services/updater';
import { globalSearch } from '../services/search';
import { dashboardSummary } from '../services/dashboard';
import * as references from '../services/references';
import * as skills from '../services/skills';
import { normalizeSkillDrafts } from '../services/skill-logic';
import { ytDlpVersion } from '../services/ytdlp';
import { getImageProvider } from '../providers/image';
import { getSttProvider, getTtsProvider } from '../providers/audio';
import { PROVIDERS } from '@shared/providers';
import { readFileSync } from 'node:fs';

type Handlers = { [C in IpcChannel]: (input: IpcParsed<C>, win: BrowserWindow | null) => unknown };

const ALLOWED_EXTERNAL_HOSTS = [
  'docs.claude.com',
  'console.anthropic.com',
  'platform.claude.com',
  'platform.openai.com',
  'ai.google.dev',
  'aistudio.google.com',
  'openrouter.ai',
  'elevenlabs.io',
  'zernio.com',
  'docs.zernio.com',
  'ffmpeg.org',
  'github.com',
];

/** Abre somente URLs https de domínios conhecidos (documentação/credenciais). */
export function isAllowedExternal(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && ALLOWED_EXTERNAL_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

async function saveTextFile(win: BrowserWindow | null, fileName: string, content: string, title: string): Promise<{ saved: string | null }> {
  const opts = { title, defaultPath: `${getPaths().exports}/${fileName}` };
  const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
  if (r.canceled || !r.filePath) return { saved: null };
  writeFileSync(r.filePath, content, 'utf8');
  return { saved: r.filePath };
}

const FILTERS = {
  image: [{ name: 'Imagens', extensions: assets.IMPORT_EXTENSIONS.image }],
  audio: [{ name: 'Áudio', extensions: assets.IMPORT_EXTENSIONS.audio }],
  video: [{ name: 'Vídeo', extensions: assets.IMPORT_EXTENSIONS.video }],
  media: [{ name: 'Mídia', extensions: [...assets.IMPORT_EXTENSIONS.image, ...assets.IMPORT_EXTENSIONS.audio, ...assets.IMPORT_EXTENSIONS.video] }],
  any: [{ name: 'Todos os arquivos', extensions: ['*'] }],
};

async function pickFiles(win: BrowserWindow | null, kind: keyof typeof FILTERS, multiple: boolean, title?: string): Promise<string[]> {
  const opts: Electron.OpenDialogOptions = { title, properties: multiple ? ['openFile', 'multiSelections'] : ['openFile'], filters: FILTERS[kind] };
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
  return r.canceled ? [] : r.filePaths;
}

export const handlers: Handlers = {
  'app.info': () => ({
    version: app.getVersion(),
    name: 'HISTORIEI',
    dataDir: getPaths().root,
    platform: process.platform,
    packaged: app.isPackaged,
    providers: PROVIDERS,
  }),
  'app.openExternal': async ({ url }) => {
    if (!isAllowedExternal(url)) throw new AppError('FORBIDDEN', 'Endereço não permitido.');
    await shell.openExternal(url);
    return true;
  },
  'app.revealDataDir': async () => {
    await shell.openPath(getPaths().root);
    return true;
  },
  'app.pickFiles': ({ kind, multiple, title }, win) => pickFiles(win, kind, multiple, title),
  'app.pickDirectory': async ({ title }, win) => {
    const opts: Electron.OpenDialogOptions = { title, properties: ['openDirectory', 'createDirectory'] };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return r.canceled ? null : (r.filePaths[0] ?? null);
  },

  'settings.get': () => settings.getSettings(),
  'settings.update': ({ patch }) => {
    const s = settings.updateSettings(patch);
    setJobConcurrency(s.maxConcurrentJobs);
    if ('updates' in patch) updater.applyChannel();
    return s;
  },

  'credentials.status': () => providers.providerStatuses(),
  'credentials.set': ({ providerId, fields }) => {
    creds.setCredential(providerId, fields);
    return providers.providerStatuses();
  },
  'credentials.remove': ({ providerId }) => {
    creds.removeCredential(providerId);
    return providers.providerStatuses();
  },
  'credentials.test': ({ providerId }) => providers.testProvider(providerId),

  'projects.list': ({ includeArchived }) => projects.listProjects(includeArchived),
  'projects.get': ({ id }) => projects.getProject(id),
  'projects.create': (input) => projects.createProject(input),
  'projects.update': ({ id, patch }) => projects.updateProject(id, patch),
  'projects.archive': ({ id }) => projects.setProjectStatus(id, 'archived'),
  'projects.restore': ({ id }) => projects.setProjectStatus(id, 'active'),
  'projects.delete': ({ id, confirmName }) => {
    projects.deleteProject(id, confirmName);
    return true;
  },
  'projects.duplicate': ({ id }) => projects.duplicateProject(id),

  'stories.list': ({ projectId }) => narrative.listStories(projectId),
  'stories.get': ({ id }) => ({ story: narrative.getStory(id), scenes: narrative.listScenes(id) }),
  'stories.create': ({ projectId, title }) => narrative.createStory(projectId, title),
  'stories.update': ({ id, patch, versionNote }) => narrative.updateStory(id, patch, { origin: versionNote ? 'user' : 'autosave', note: versionNote }),
  'stories.delete': ({ id }) => {
    narrative.deleteStory(id);
    return true;
  },
  'stories.export': async ({ id, format }, win) => {
    const f = narrative.exportStory(id, format);
    const r = await saveTextFile(win, f.fileName, f.content, 'Exportar história');
    if (r.saved) log({ category: 'story', action: 'story.export', source: 'user', status: 'ok', message: `História exportada (${format}).`, details: { file: r.saved } });
    return r;
  },
  'scenes.list': ({ storyId }) => narrative.listScenes(storyId),
  'scenes.create': ({ storyId, title }) => narrative.createScene(storyId, title),
  'scenes.bulkCreate': ({ storyId, scenes }) => {
    const created = tx(() => scenes.map((s) => narrative.createScene(storyId, s.title, s)));
    log({ category: 'story', action: 'scenes.bulkCreate', source: 'user', status: 'ok', message: `${created.length} cena(s) criada(s) a partir do assistente.` });
    return narrative.listScenes(storyId);
  },
  'scenes.update': ({ id, patch, versionNote }) => narrative.updateScene(id, patch, { origin: versionNote ? 'user' : 'autosave', note: versionNote }),
  'scenes.delete': ({ id }) => {
    narrative.deleteScene(id);
    return true;
  },
  'scenes.reorder': ({ storyId, orderedIds }) => narrative.reorderScenes(storyId, orderedIds),

  'characters.list': ({ projectId }) => narrative.listCharacters(projectId),
  'characters.create': ({ projectId, name }) => narrative.createCharacter(projectId, name),
  'characters.update': ({ id, patch, versionNote }) => narrative.updateCharacter(id, patch, { origin: versionNote ? 'user' : 'autosave', note: versionNote }),
  'characters.delete': ({ id }) => {
    narrative.deleteCharacter(id);
    return true;
  },
  'world.list': ({ projectId }) => narrative.listWorld(projectId),
  'world.create': ({ projectId, kind, title }) => narrative.createWorldEntry(projectId, kind, title),
  'world.update': ({ id, patch }) => narrative.updateWorldEntry(id, patch),
  'world.delete': ({ id }) => {
    narrative.deleteWorldEntry(id);
    return true;
  },

  'references.list': ({ projectId }) => references.listReferences(projectId),
  'references.get': ({ id }) => ({ reference: references.getReference(id), frames: references.referenceFrames(id) }),
  'references.addUrl': ({ projectId, url }) => references.addFromUrl(projectId, url),
  'references.addFile': async ({ projectId }, win) => {
    const [file] = await pickFiles(win, 'video', false, 'Escolha o vídeo de referência');
    return file ? references.addFromFile(projectId, file) : null;
  },
  'references.update': ({ id, patch }) => references.updateReference(id, patch),
  'references.delete': ({ id, deleteVideo }) => {
    references.deleteReference(id, deleteVideo);
    return true;
  },
  'references.remeasure': ({ id }) => references.remeasure(id),
  'references.analyze': (input) => references.startAnalysis(input),
  'references.createStyle': ({ id, applyToProject }) => references.createStyleFromReference(id, applyToProject),
  'references.createStory': (input) => references.startStoryFromReference(input),
  'skills.list': (f) => skills.listSkills(f),
  'skills.save': (input) => skills.saveSkill(input),
  'skills.favorite': ({ id, favorite }) => skills.setSkillFavorite(id, favorite),
  'skills.delete': ({ id }) => {
    skills.deleteSkill(id);
    return true;
  },
  'skills.createStyle': (input) => skills.styleFromSkills(input),
  'skills.createStory': (input) => references.startStory(input),
  'skills.export': async ({ ids }, win) => saveTextFile(win, 'historiei-skills.json', skills.exportSkills(ids), 'Exportar biblioteca de skills'),
  'skills.import': async (_i, win) => {
    const [file] = await pickFiles(win, 'any', false, 'Importar skills (JSON)');
    if (!file) return { imported: 0 };
    return skills.importSkills(readFileSync(file, 'utf8'), normalizeSkillDrafts);
  },
  'references.tools': async () => {
    try {
      return { ytDlp: { ok: true, detail: await ytDlpVersion() } };
    } catch (err) {
      return { ytDlp: { ok: false, detail: (err as AppError).hint ?? (err as Error).message } };
    }
  },
  'styles.list': () => styles.listStyles(),
  'styles.save': (input) => styles.saveStyle(input),
  'styles.duplicate': ({ id }) => styles.duplicateStyle(id),
  'styles.delete': ({ id }) => {
    styles.deleteStyle(id);
    return true;
  },
  'styles.export': async ({ ids }, win) => saveTextFile(win, 'historiei-estilos.json', styles.exportStyles(ids), 'Exportar estilos'),
  'styles.import': async (_i, win) => {
    const [file] = await pickFiles(win, 'any', false, 'Importar estilos (JSON)');
    if (!file) return { imported: 0 };
    let data: { format?: string; styles?: Array<Record<string, unknown>> };
    try {
      data = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      throw new AppError('VALIDATION', 'Arquivo JSON inválido.');
    }
    if (data.format !== styles.STYLE_EXPORT_FORMAT || !Array.isArray(data.styles)) throw new AppError('VALIDATION', 'Este arquivo não é uma exportação de estilos do HISTORIEI.');
    const { ipcContract } = await import('@shared/ipc');
    let n = 0;
    for (const raw of data.styles.slice(0, 200)) {
      const parsed = ipcContract['styles.save'].safeParse({ ...raw, id: undefined });
      if (parsed.success) {
        styles.saveStyle(parsed.data);
        n++;
      }
    }
    return { imported: n };
  },

  'versions.list': ({ entityType, entityId }) => versions.listVersions(entityType, entityId),
  'versions.restore': ({ id }) => restoreVersion(id),

  'ai.providers': () => providers.providerStatuses(),
  'ai.models': ({ providerId, refresh }) => providers.chatModels(providerId, refresh),
  'ai.assist': (input) => runAssist(input),

  'chat.conversations.list': ({ projectId }) => chat.listConversations(projectId),
  'chat.conversations.create': (input) => chat.createConversation(input),
  'chat.conversations.update': ({ id, patch }) => chat.updateConversation(id, patch),
  'chat.conversations.delete': ({ id }) => {
    chat.deleteConversation(id);
    return true;
  },
  'chat.messages.list': ({ conversationId }) => chat.listMessages(conversationId),
  'chat.send': ({ conversationId, content, params }) => chat.sendMessage(conversationId, content, params),
  'chat.regenerate': ({ conversationId }) => chat.regenerate(conversationId),
  'chat.editAndResend': ({ messageId, content }) => chat.editAndResend(messageId, content),
  'chat.cancel': ({ messageId }) => chat.cancelMessage(messageId),
  'chat.export': async ({ conversationId, format }, win) => {
    const f = chat.exportConversation(conversationId, format);
    return saveTextFile(win, f.fileName, f.content, 'Exportar conversa');
  },
  'chat.saveToStory': ({ messageId, storyId, field }) => {
    chat.saveMessageToStory(messageId, storyId, field);
    return true;
  },

  'assets.list': (f) => assets.listAssets(f),
  'assets.import': async ({ projectId, kind }, win) => {
    const files = await pickFiles(win, kind, true, 'Importar mídia');
    if (!files.length) return { imported: [], skipped: [] };
    return assets.importFiles(projectId, files);
  },
  'assets.update': ({ id, patch }) => assets.updateAsset(id, patch),
  'assets.delete': ({ id }) => {
    assets.deleteAsset(id);
    return true;
  },
  'assets.reveal': ({ id }) => {
    shell.showItemInFolder(assets.assetPath(assets.getAsset(id)));
    return true;
  },
  'assets.exportCopy': async ({ id }, win) => {
    const a = assets.getAsset(id);
    const ext = a.fileName.split('.').pop();
    const opts = { title: 'Salvar cópia', defaultPath: `${a.title.replace(/[^\p{L}\p{N}\- _]/gu, '').trim() || 'arquivo'}.${ext}` };
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return { saved: null };
    writeFileSync(r.filePath, readFileSync(assets.assetPath(a)));
    log({ category: a.kind === 'image' ? 'image' : a.kind === 'audio' ? 'audio' : 'video', action: 'assets.export', source: 'user', status: 'ok', projectId: a.projectId, message: `Arquivo exportado: ${a.title}` });
    return { saved: r.filePath };
  },

  'images.generate': (input) => production.startImageGeneration(input),
  'images.models': async ({ providerId }) => {
    const p = getImageProvider(providerId);
    return { models: await p.suggestedModels(), supportsNegativePrompt: p.supportsNegativePrompt, supportsReferences: p.supportsReferences };
  },
  'stt.models': ({ providerId }) => getSttProvider(providerId).models(),
  'tts.voices': async ({ providerId }) => {
    const p = getTtsProvider(providerId);
    const [voices, models] = await Promise.all([p.voices(), p.models()]);
    return { voices, models, supportsSpeed: p.supportsSpeed, supportsInstructions: p.supportsInstructions };
  },
  'tts.generate': (input) => production.startTts(input),
  'stt.transcribe': (input) => production.startTranscription(input),
  'subtitles.get': ({ assetId }) => subtitles.readSubtitleDoc(assets.getAsset(assetId)),
  'subtitles.save': ({ assetId, cues }) => subtitles.saveSubtitleCues(assetId, cues),
  'subtitles.create': ({ projectId, title, cues }) => subtitles.createSubtitleAsset({ projectId, title, cues, source: 'manual' }),
  'subtitles.export': async ({ assetId, format }, win) => {
    const f = subtitles.exportSubtitle(assetId, format);
    return saveTextFile(win, f.fileName, f.content, 'Exportar legenda');
  },

  'compositions.list': ({ projectId }) => compositions.listCompositions(projectId),
  'compositions.get': ({ id }) => compositions.getComposition(id),
  'compositions.create': ({ projectId, title, presetId }) => compositions.createComposition(projectId, title, presetId),
  'compositions.update': ({ id, patch, autosave }) => compositions.updateComposition(id, patch, { autosave }),
  'compositions.delete': ({ id }) => {
    compositions.deleteComposition(id);
    return true;
  },
  'compositions.autoAssemble': (input) => compositions.autoAssemble(input),
  'render.presets': () => compositions.RENDER_PRESETS,
  'render.start': (input) => startRender(input),

  'jobs.list': ({ activeOnly, limit }) => listJobs(activeOnly, limit),
  'jobs.cancel': ({ id }) => cancelJob(id),

  'zernio.accounts': ({ refresh }) => publishing.listZernioAccounts(refresh),
  'publications.list': ({ projectId }) => publishing.listPublications(projectId),
  'publications.saveDraft': (input) => publishing.saveDraft({ ...input, projectId: input.projectId }),
  'publications.submit': ({ id }) => publishing.submitPublication(id),
  'publications.refresh': ({ id }) => publishing.refreshPublication(id),
  'publications.cancel': ({ id }) => publishing.cancelPublication(id),
  'publications.delete': ({ id }) => {
    publishing.deletePublication(id);
    return true;
  },

  'logs.query': (f) => logs.queryLogs(f),
  'logs.export': async ({ format, filters }, win) => {
    const f = logs.exportLogs(format, filters);
    const r = await saveTextFile(win, f.fileName, f.content, 'Exportar logs');
    if (r.saved) log({ category: 'system', action: 'logs.export', source: 'user', status: 'ok', message: `${f.count} evento(s) exportado(s) em ${format.toUpperCase()}.` });
    return r;
  },
  'logs.diagnostics': async (_i, win) => {
    const report = await healthReport(false);
    const { items } = logs.queryLogs({ limit: 2000, offset: 0 });
    const s = settings.getSettings();
    const bundle = {
      format: 'historiei.diagnostics.v1',
      generatedAt: new Date().toISOString(),
      health: report,
      settings: { ...s, pricing: Object.keys(s.pricing).length },
      providers: providers.providerStatuses().map((p) => ({ id: p.id, configured: p.configured, lastTest: p.lastTest })),
      recentLogs: items,
      note: 'Pacote de diagnóstico sem chaves, tokens ou senhas. Revise antes de compartilhar.',
    };
    return saveTextFile(win, `historiei-diagnostico-${Date.now()}.json`, JSON.stringify(bundle, null, 2), 'Salvar pacote de diagnóstico');
  },
  'logs.purge': ({ olderThanDays }) => logs.purgeLogs(olderThanDays),
  'usage.summary': ({ projectId, sinceDays }) => usageSummary(sinceDays, projectId),

  'health.report': ({ testConnections }) => healthReport(testConnections),
  'backup.list': () => backup.listBackups(),
  'backup.create': ({ includeMedia }) => backup.createBackup({ includeMedia }),
  'backup.verify': ({ file }) => backup.verifyBackup(file),
  'backup.restore': ({ file }) => backup.restoreBackup(file),
  'backup.pickFile': async (_i, win) => {
    const opts: Electron.OpenDialogOptions = { title: 'Selecione o manifest.json do backup', properties: ['openFile'], filters: [{ name: 'Manifesto de backup', extensions: ['json'] }], defaultPath: backup.backupDir() };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return r.canceled ? null : (r.filePaths[0] ?? null);
  },
  'updates.state': () => updater.getUpdateState(),
  'updates.check': () => updater.checkForUpdates(),
  'updates.download': () => updater.downloadUpdate(),
  'updates.install': async () => {
    await updater.installUpdate();
    return true;
  },
  'search.global': ({ q }) => globalSearch(q),
  'dashboard.summary': () => dashboardSummary(),
};

export { getImageProvider, getSttProvider };
