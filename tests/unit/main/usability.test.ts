import { setupTestData } from './helpers';
import * as projects from '../../../src/main/services/projects';
import * as narrative from '../../../src/main/services/narrative';
import { listVersions } from '../../../src/main/services/versions';
import { globalSearch } from '../../../src/main/services/search';
import { likeContains, searchNorm, tx, run, get } from '../../../src/main/db/database';
import { parseNumberBr } from '../../../src/shared/text';

describe('normalização da busca', () => {
  it('ignora acentos e maiúsculas', () => {
    expect(searchNorm('AÇÃO na Estação')).toBe('acao na estacao');
    expect(searchNorm(null)).toBe('');
  });
  it('escapa curingas do LIKE', () => {
    expect(likeContains('50%_a\\b')).toBe('%50\\%\\_a\\\\b%');
  });
});

describe('números digitados em pt-BR', () => {
  it.each([
    ['1,5', 1.5],
    ['1.5', 1.5],
    ['1.234,5', 1234.5],
    [' 12 ', 12],
    ['', null],
    ['abc', null],
    ['-3', -3],
  ])('%s → %s', (text, expected) => {
    expect(parseNumberBr(text)).toBe(expected);
  });
});

describe('busca e dados com setup isolado', () => {
  let cleanup: () => void;
  beforeEach(() => {
    cleanup = setupTestData().cleanup;
  });
  afterEach(() => cleanup());

  it('busca global encontra “AÇÃO” digitando “acao” e não trata _ como curinga', () => {
    const p = projects.createProject({ name: 'Canal', description: '', tags: [], styleId: null, aspectRatio: '9:16' });
    narrative.createStory(p.id, 'AÇÃO no túnel');
    narrative.createStory(p.id, 'Outra história');
    expect(globalSearch('acao').map((h) => h.title)).toContain('AÇÃO no túnel');
    expect(globalSearch('tunel').map((h) => h.title)).toContain('AÇÃO no túnel');
    expect(globalSearch('_')).toHaveLength(0);
  });

  it('busca global não mostra itens de projetos arquivados', () => {
    const p = projects.createProject({ name: 'Antigo', description: '', tags: [], styleId: null, aspectRatio: '9:16' });
    narrative.createStory(p.id, 'Farol esquecido');
    projects.setProjectStatus(p.id, 'archived');
    expect(globalSearch('farol')).toHaveLength(0);
  });

  it('excluir uma história também apaga as versões dela e das cenas', () => {
    const p = projects.createProject({ name: 'P', description: '', tags: [], styleId: null, aspectRatio: '9:16' });
    const s = narrative.createStory(p.id, 'T');
    narrative.updateStory(s.id, { script: 'texto' });
    const sc = narrative.createScene(s.id, 'Cena');
    narrative.updateScene(sc.id, { narration: 'oi' });
    expect(listVersions('story', s.id).length).toBeGreaterThan(0);
    narrative.deleteStory(s.id);
    expect(listVersions('story', s.id)).toHaveLength(0);
    expect(listVersions('scene', sc.id)).toHaveLength(0);
  });

  it('reordenar com lista parcial mantém as cenas não citadas no fim', () => {
    const p = projects.createProject({ name: 'P', description: '', tags: [], styleId: null, aspectRatio: '9:16' });
    const s = narrative.createStory(p.id, 'T');
    const [a, b, c] = ['A', 'B', 'C'].map((t) => narrative.createScene(s.id, t)) as [ReturnType<typeof narrative.createScene>, ReturnType<typeof narrative.createScene>, ReturnType<typeof narrative.createScene>];
    const out = narrative.reorderScenes(s.id, [c.id, c.id, 'inexistente']);
    expect(out.map((x) => x.title)).toEqual(['C', 'A', 'B']);
    expect(out.map((x) => x.position)).toEqual([0, 1, 2]);
    void a;
    void b;
  });

  it('transações aninhadas: erro interno desfaz tudo', () => {
    const p = projects.createProject({ name: 'P', description: '', tags: [], styleId: null, aspectRatio: '9:16' });
    const s = narrative.createStory(p.id, 'T');
    expect(() =>
      tx(() => {
        narrative.createScene(s.id, 'dentro');
        tx(() => {
          run('UPDATE stories SET title = ? WHERE id = ?', 'mudado', s.id);
          throw new Error('falha');
        });
      }),
    ).toThrow('falha');
    expect(narrative.listScenes(s.id)).toHaveLength(0);
    expect(get<{ title: string }>('SELECT title FROM stories WHERE id = ?', s.id)?.title).toBe('T');
    // Depois da falha, novas transações funcionam normalmente.
    tx(() => narrative.createScene(s.id, 'ok'));
    expect(narrative.listScenes(s.id)).toHaveLength(1);
  });
});
