import { readFileSync } from 'node:fs';
import { setupTestData } from './helpers';
import * as projects from '../../../src/main/services/projects';
import * as narrative from '../../../src/main/services/narrative';
import { listVersions } from '../../../src/main/services/versions';
import { restoreVersion } from '../../../src/main/services/restore';
import { ensureBuiltinStyles, listStyles, saveStyle, deleteStyle, composeImagePrompt, getStyle, BUILTIN_STYLES } from '../../../src/main/services/styles';
import { setCredential, hasCredential, requireCredential, removeCredential } from '../../../src/main/services/credentials';
import { getPaths } from '../../../src/main/core/paths';
import { all } from '../../../src/main/db/database';

let cleanup: () => void;
beforeEach(() => {
  cleanup = setupTestData().cleanup;
});
afterEach(() => cleanup());

describe('projetos', () => {
  it('cria, edita, arquiva, duplica e exige o nome para excluir', () => {
    const p = projects.createProject({ name: 'Canal', description: '', tags: ['a'], styleId: null, aspectRatio: '9:16' });
    expect(projects.listProjects(false)).toHaveLength(1);
    projects.updateProject(p.id, { name: 'Canal 2' });
    expect(projects.getProject(p.id).name).toBe('Canal 2');
    projects.setProjectStatus(p.id, 'archived');
    expect(projects.listProjects(false)).toHaveLength(0);
    expect(projects.listProjects(true)).toHaveLength(1);
    narrative.createStory(p.id, 'História');
    const copy = projects.duplicateProject(p.id);
    expect(narrative.listStories(copy.id)).toHaveLength(1);
    expect(() => projects.deleteProject(p.id, 'nome errado')).toThrow();
    projects.deleteProject(p.id, 'Canal 2');
    expect(() => projects.getProject(p.id)).toThrow();
    expect(narrative.listStories(copy.id)).toHaveLength(1);
  });
});

describe('histórias, cenas e versões', () => {
  it('versiona alterações e restaura guardando o estado atual', () => {
    const p = projects.createProject({ name: 'P', description: '', tags: [], styleId: null, aspectRatio: '9:16' });
    const s = narrative.createStory(p.id, 'T');
    narrative.updateStory(s.id, { script: 'versão A' }, { origin: 'user', note: 'A' });
    narrative.updateStory(s.id, { script: 'versão B' }, { origin: 'autosave' });
    const versions = listVersions('story', s.id);
    const a = versions.find((v) => v.note === 'A')!;
    restoreVersion(a.id);
    expect(narrative.getStory(s.id).script).toBe('versão A');
    expect(listVersions('story', s.id).some((v) => v.note.includes('Antes da restauração'))).toBe(true);
  });
  it('versão manual sem mudanças promove a última automática (sem duplicar)', () => {
    const p = projects.createProject({ name: 'P', description: '', tags: [], styleId: null, aspectRatio: '9:16' });
    const s = narrative.createStory(p.id, 'T');
    narrative.updateStory(s.id, { script: 'x' }, { origin: 'autosave' });
    const before = listVersions('story', s.id).length;
    narrative.updateStory(s.id, {}, { origin: 'user', note: 'Aprovado' });
    const after = listVersions('story', s.id);
    expect(after.length).toBe(before);
    expect(after.some((v) => v.note === 'Aprovado' && v.origin === 'user')).toBe(true);
  });
  it('reordena cenas e exporta em Fountain', () => {
    const p = projects.createProject({ name: 'P', description: '', tags: [], styleId: null, aspectRatio: '9:16' });
    const s = narrative.createStory(p.id, 'Trem');
    const c1 = narrative.createScene(s.id, 'Um', { narration: 'primeira' });
    const c2 = narrative.createScene(s.id, 'Dois', { narration: 'segunda' });
    expect(narrative.reorderScenes(s.id, [c2.id, c1.id]).map((x) => x.title)).toEqual(['Dois', 'Um']);
    const f = narrative.exportStory(s.id, 'fountain');
    expect(f.content).toContain('Title: Trem');
  });
});

describe('estilos', () => {
  it('instala estilos de fábrica, protege-os e compõe prompt com a cena primeiro', () => {
    ensureBuiltinStyles();
    const list = listStyles();
    expect(list.filter((s) => s.builtin).length).toBe(BUILTIN_STYLES.length);
    expect(() => deleteStyle('style_anime')).toThrow();
    const anime = getStyle('style_anime');
    const prompt = composeImagePrompt('a train station at dawn', ['old man, gray beard'], anime);
    expect(prompt.indexOf('a train station')).toBe(0);
    expect(prompt.indexOf('old man')).toBeGreaterThan(prompt.indexOf('train station'));
    const mine = saveStyle({ name: 'Meu', category: 'custom', description: '', data: anime.data });
    expect(mine.builtin).toBe(false);
    deleteStyle(mine.id);
  });
});

describe('credenciais', () => {
  it('guarda cifrado, nunca em texto puro e nunca no banco', () => {
    setCredential('openai', { apiKey: 'sk-proj-SEGREDO-DE-TESTE-123' });
    expect(hasCredential('openai')).toBe(true);
    expect(requireCredential('openai')).toBe('sk-proj-SEGREDO-DE-TESTE-123');
    const raw = readFileSync(getPaths().credentials);
    expect(raw.toString('utf8')).not.toContain('SEGREDO');
    const dump = JSON.stringify(all('SELECT * FROM settings')) + JSON.stringify(all('SELECT * FROM logs')) + JSON.stringify(all('SELECT * FROM provider_state'));
    expect(dump).not.toContain('SEGREDO');
    removeCredential('openai');
    expect(hasCredential('openai')).toBe(false);
    expect(() => requireCredential('openai')).toThrow(/não está configurado/);
  });
});
