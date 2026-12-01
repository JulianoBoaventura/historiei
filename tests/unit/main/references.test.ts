import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import {
  buildStoryPrompt,
  classifyReferenceUrl,
  colorStats,
  computeRhythm,
  extractJsonObject,
  finishFromColor,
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
  aspectLabel,
} from '../../../src/main/services/reference-analysis';
import { setupTestData } from './helpers';
import * as projects from '../../../src/main/services/projects';
import * as references from '../../../src/main/services/references';
import { listScenes, getStory } from '../../../src/main/services/narrative';
import { ensureBuiltinStyles, getStyle } from '../../../src/main/services/styles';
import { getJob } from '../../../src/main/core/jobs';
import * as skills from '../../../src/main/services/skills';
import { mergeSkill, normalizeSkillDrafts, skillKey, skillsPromptBlock } from '../../../src/main/services/skill-logic';
import { registerChatProviderForTesting, resetChatProvidersForTesting } from '../../../src/main/providers/ai/registry';
import type { ChatRequest } from '../../../src/main/providers/ai/types';
import type { ReferenceMetrics } from '@shared/types';

describe('referência: link colado', () => {
  it('reconhece Reels do Instagram, TikTok e YouTube como páginas (yt-dlp)', () => {
    expect(classifyReferenceUrl('https://www.instagram.com/reel/Dfe3f12Bbyg/?bqrl=abc')).toMatchObject({ kind: 'platform', platform: 'Instagram' });
    expect(classifyReferenceUrl('https://vm.tiktok.com/ZM123/')).toMatchObject({ kind: 'platform', platform: 'TikTok' });
    expect(classifyReferenceUrl('https://youtu.be/abc')).toMatchObject({ kind: 'platform', platform: 'YouTube' });
  });
  it('baixa direto arquivos de vídeo e recusa links inválidos', () => {
    expect(classifyReferenceUrl(' https://cdn.exemplo.com/v/clip.MP4?x=1 ').kind).toBe('direct');
    expect(() => classifyReferenceUrl('não é link')).toThrow(/Link inválido/);
    expect(() => classifyReferenceUrl('file:///C:/video.mp4')).toThrow(/http/);
  });
});

describe('referência: medição', () => {
  it('lê cortes do showinfo e silêncios do silencedetect', () => {
    const stderr = [
      '[Parsed_showinfo_2 @ 0x1] n:   0 pts:  31744 pts_time:2.067   duration:512',
      '[Parsed_showinfo_2 @ 0x1] n:   1 pts:  61440 pts_time:4.0     duration:512',
      '[silencedetect @ 0x2] silence_start: 1.5',
      '[silencedetect @ 0x2] silence_end: 2.5 | silence_duration: 1',
      '[silencedetect @ 0x2] silence_start: 5.5',
    ].join('\n');
    expect(parseSceneCuts(stderr)).toEqual([2.067, 4]);
    expect(parseSilences(stderr, 6)).toEqual([
      { start: 1.5, end: 2.5 },
      { start: 5.5, end: 6 },
    ]);
    expect(soundRatio(6, parseSilences(stderr, 6))).toBe(0.75);
  });
  it('calcula ritmo, gancho e curva de cortes (unindo flashes)', () => {
    const r = computeRhythm(10_000, [1, 1.1, 2.5, 6]);
    expect(r.shotCount).toBe(4);
    expect(r.shots[0]).toEqual({ startMs: 0, endMs: 1000 });
    expect(r.hookCuts).toBe(2);
    expect(r.firstCutMs).toBe(1000);
    expect(r.cutsPerMinute).toBe(18);
    expect(r.pacingCurve.reduce((a, b) => a + b, 0)).toBe(3);
    expect(computeRhythm(5000, []).shotCount).toBe(1);
  });
  it('escolhe quadros-chave com o gancho e no máximo o limite', () => {
    const shots = Array.from({ length: 30 }, (_, i) => ({ startMs: i * 1000, endMs: (i + 1) * 1000 }));
    const t = pickKeyframeTimes(shots, 30_000, 12);
    expect(t.length).toBeLessThanOrEqual(12);
    expect(t[0]).toBe(500);
    expect([...t].sort((a, b) => a - b)).toEqual(t);
  });
  it('mede cor e converte em acabamento do estilo', () => {
    const red = Buffer.alloc(4 * 4 * 3);
    for (let i = 0; i < 16; i++) red[i * 3] = 255;
    const c = colorStats(red, 4, 4)!;
    expect(c.palette[0]).toBe('#FF0000');
    expect(c.saturation).toBe(1);
    expect(c.warmth).toBe(1);
    expect(finishFromColor(c).warmth).toBeGreaterThan(0);
    const gray = Buffer.alloc(4 * 4 * 3, 128);
    expect(finishFromColor(colorStats(gray, 4, 4)).saturation).toBe(0);
    expect(colorStats(Buffer.alloc(0), 4, 4)).toBeNull();
    expect(aspectLabel(1080, 1920)).toBe('9:16');
    expect(aspectLabel(1080, 1350)).toBe('4:5');
  });
  it('lê legendas automáticas sem repetir linhas e mede a fala', () => {
    const vtt = `WEBVTT\n\n00:00:00.000 --> 00:00:01.500 align:start\nVocê sabia<00:00:00.500><c> que</c>\n\n00:00:01.500 --> 00:00:03.000\nVocê sabia que\no mar brilha?\n\n00:01:00.000 --> 00:01:02.000\nFim.`;
    const parts = parseVtt(vtt);
    expect(parts.map((p) => p.text)).toEqual(['Você sabia que', 'o mar brilha?', 'Fim.']);
    expect(parts[2]!.start).toBe(60_000);
    const s = speechStats(parts, 60_000)!;
    expect(s.words).toBe(7);
    expect(s.wordsPerMinute).toBe(7);
    expect(s.hookText).toBe('Você sabia que o mar brilha?');
  });
});

describe('referência: IA', () => {
  it('normaliza a resposta da IA com valores seguros', () => {
    const p = normalizeProfile(extractJsonObject('```json\n{"summary":"ok","visual":{"medium":"Animação 3D","cameraFx":"voar","captionStyle":"x"},"structure":{"beats":[{"name":"Gancho","startSec":"0","endSec":3}]}}\n```')!);
    expect(p.summary).toBe('ok');
    expect(p.visual.cameraFx).toBe('zoom_in');
    expect(p.visual.captionStyle).toBe('word_by_word');
    expect(p.structure.beats[0]).toMatchObject({ name: 'Gancho', startSec: 0, endSec: 3 });
    expect(p.doNotCopy).toEqual([]);
    expect(styleCategoryFor(p.visual.medium)).toBe('3d');
    expect(extractJsonObject('sem json')).toBeNull();
  });
  it('mantém as durações das cenas do original ao montar a nova história', () => {
    const shots = [800, 900, 3000, 700, 2600].reduce<Array<{ startMs: number; endMs: number }>>((acc, len) => {
      const start = acc.length ? acc[acc.length - 1]!.endMs : 0;
      return [...acc, { startMs: start, endMs: start + len }];
    }, []);
    const targets = sceneTargets(shots, 3);
    expect(targets).toHaveLength(3);
    expect(targets.reduce((a, b) => a + b, 0)).toBe(8000);
    expect(Math.min(...targets)).toBeGreaterThanOrEqual(1200);
    const g = normalizeGeneratedStory({ title: 'Nova', scenes: [{ title: 'A', durationSec: 99, cameraFx: 'pan_left' }, { title: 'B', cameraFx: '???' }] }, targets, 'shake');
    expect(g.scenes.map((s) => s.durationMs)).toEqual(targets.slice(0, 2));
    expect(g.scenes[1]!.cameraFx).toBe('shake');
  });
});

describe('biblioteca de skills: regras', () => {
  it('identifica a mesma técnica pelo nome, sem acento nem pontuação', () => {
    expect(skillKey('Gancho com Pergunta!')).toBe('gancho-com-pergunta');
    expect(skillKey('  Câmera   lenta ')).toBe(skillKey('camera lenta'));
  });
  it('normaliza categorias e descarta repetidas ou inválidas', () => {
    const d = normalizeSkillDrafts([
      { category: 'Áudio', name: 'Voz grave' },
      { category: 'audio', name: 'voz  GRAVE' },
      { category: 'animation', name: 'Parallax' },
      { category: 'Design gráfico', name: 'Tipografia bold' },
      { category: 'culinária', name: 'x' },
      { category: 'design', name: '' },
    ]);
    expect(d.map((s) => `${s.category}:${s.name}`)).toEqual(['audio:Voz grave', 'animacao:Parallax', 'design:Tipografia bold']);
  });
  it('soma uma observação preservando o texto já existente', () => {
    const cur = { description: 'minha descrição', instructions: '', promptHint: '', tags: ['a'], examples: [{ referenceId: 'r1', title: 'v1', note: '', at: '' }], uses: 1 };
    const inc = { category: 'design' as const, name: 'X', description: 'outra', instructions: 'faça assim', promptHint: 'bold', tags: ['b'] };
    const m = mergeSkill(cur, inc, { referenceId: 'r2', title: 'v2', note: '', at: '' });
    expect(m).toMatchObject({ description: 'minha descrição', instructions: 'faça assim', promptHint: 'bold', tags: ['a', 'b'], uses: 2 });
    expect(mergeSkill(cur, inc, { referenceId: 'r1', title: 'v1', note: '', at: '' }).uses).toBe(1);
    expect(skillsPromptBlock([{ category: 'audio', name: 'Voz', description: 'd', instructions: '', promptHint: '' }])).toContain('## Áudio\n- Voz: d');
  });
});

describe('calibração com os Reels reais do Instagram (cortes medidos no PC do usuário)', () => {
  it('Reel com cortes (54 s): ritmo e cenas seguem os planos', () => {
    const r = computeRhythm(54_208, [2.4, 4.166667, 4.433333, 4.833333, 12.233333, 15.5, 36.2, 37.866667, 42.1, 46.466667]);
    expect(r.shotCount).toBe(11);
    expect(r.hookCuts).toBe(1);
    const t = sceneTargets(r.shots);
    expect(t.reduce((a, b) => a + b, 0)).toBe(54_208);
    expect(Math.max(...t)).toBeLessThanOrEqual(6000);
  });
  it('Reel de motion contínuo (55 s, 1 corte detectado em 2 quadros): divide em cenas de até 6 s', () => {
    const r = computeRhythm(55_403, [21.966667, 22]);
    expect(r.shotCount).toBe(2);
    const t = sceneTargets(r.shots);
    expect(t).toHaveLength(10);
    expect(t.reduce((a, b) => a + b, 0)).toBe(55_403);
    expect(Math.max(...t)).toBeLessThanOrEqual(6000);
  });
});

/* ------------------- Integração: vídeo real medido com FFmpeg ------------------- */

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

async function waitJob(id: string) {
  for (let i = 0; i < 300; i++) {
    const j = getJob(id)!;
    if (!['queued', 'running'].includes(j.status)) return j;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('tarefa não terminou');
}

describe.runIf(hasFfmpeg)('referência ponta a ponta (FFmpeg real, IA substituída por um provedor de teste)', () => {
  let cleanup: () => void;
  let root: string;
  beforeEach(() => {
    ({ cleanup, root } = setupTestData());
    ensureBuiltinStyles();
  });
  afterEach(() => {
    resetChatProvidersForTesting();
    cleanup();
  });

  it('mede, analisa, cria estilo e uma história nova com as mesmas durações', async () => {
    // 3 planos de 2 s bem distintos (branco, barras, preto) em 9:16 com som
    const video = join(root, 'ref.mp4');
    execFileSync('ffmpeg', [
      '-y', '-v', 'error',
      '-f', 'lavfi', '-i', 'color=c=white:s=360x640:d=2:r=25',
      '-f', 'lavfi', '-i', 'smptebars=s=360x640:d=2:r=25',
      '-f', 'lavfi', '-i', 'color=c=black:s=360x640:d=2:r=25',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6',
      '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]',
      '-map', '[v]', '-map', '3:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', video,
    ]);
    const p = projects.createProject({ name: 'Ref', description: '', tags: [], styleId: null, aspectRatio: '9:16' });
    const { reference, job } = references.addFromFile(p.id, video);
    expect(reference.status).toBe('importing');
    const done = await waitJob(job.id);
    expect(done.error).toBeNull();
    let ref = references.getReference(reference.id);
    expect(ref.status).toBe('ready');
    const m = ref.metrics!;
    expect(m.aspectRatio).toBe('9:16');
    expect(m.shotCount).toBe(3);
    expect(Math.abs(m.avgShotMs - 2000)).toBeLessThan(200);
    expect(m.soundRatio).toBeGreaterThan(0.9);
    expect(m.color!.palette.length).toBeGreaterThanOrEqual(3);
    const frames = references.referenceFrames(ref.id);
    expect(frames.length).toBe(m.keyframeTimesMs.length);
    expect(frames.length).toBeGreaterThanOrEqual(3);

    // Sem análise não há estilo nem história
    expect(() => references.createStyleFromReference(ref.id, false)).toThrow(/Analise/);

    const seen: ChatRequest[] = [];
    registerChatProviderForTesting('anthropic', () => ({
      id: 'anthropic',
      listModels: async () => [],
      testConnection: async () => 'ok',
      chat: async (req) => {
        seen.push(req);
        const isStory = req.system?.includes('roteirista');
        const body = isStory
          ? { title: 'O farol que piscava', logline: 'l', script: 's', scenes: [1, 2, 3].map((i) => ({ title: `Cena ${i}`, narration: `n${i}`, imagePrompt: 'lighthouse', cameraFx: 'zoom_out', durationSec: 9 })) }
          : { summary: 'Animação 2D com cortes a cada 2 s', visual: { medium: 'cartoon', promptSuffix: 'flat 2D cartoon', cameraFx: 'pan_right', captionStyle: 'sentence' }, structure: { hook: { technique: 'pergunta' }, beats: [{ name: 'Gancho', startSec: 0, endSec: 2, purpose: 'prender' }] }, doNotCopy: ['nome do canal'], skills: [{ category: 'animacao', name: 'Corte seco a cada 2 s', instructions: 'Troque de plano a cada 2 s', tags: ['pan_right'] }, { category: 'áudio', name: 'Trilha contínua', instructions: 'Música do início ao fim' }, { category: 'design', name: 'Paleta alto contraste', promptHint: 'high contrast palette' }, { category: '???', name: 'inválida' }] };
        return { text: JSON.stringify(body), usage: { inputTokens: 10, outputTokens: 10 }, stopReason: 'end_turn', model: req.model };
      },
    }));

    expect(() => references.startAnalysis({ id: ref.id, providerId: 'anthropic', model: 'm', confirmCost: false })).toThrow(/custo/);
    const aj = await waitJob(references.startAnalysis({ id: ref.id, providerId: 'anthropic', model: 'm', confirmCost: true }).id);
    expect(aj.error).toBeNull();
    expect(seen[0]!.messages[0]!.images!.length).toBe(frames.length);
    expect(seen[0]!.messages[0]!.content).toContain('Planos (cortes detectados): 3');
    ref = references.getReference(ref.id);
    expect(ref.status).toBe('analyzed');
    expect(ref.profile!.visual.promptSuffix).toBe('flat 2D cartoon');

    const { styleId } = references.createStyleFromReference(ref.id, true);
    const style = getStyle(styleId);
    expect(style.category).toBe('cartoon');
    expect(style.data.defaultCameraFx).toBe('pan_right');
    expect(style.data.captionStyle).toBe('sentence');
    expect(projects.getProject(p.id).styleId).toBe(styleId);

    const sj = await waitJob(references.startStoryFromReference({ id: ref.id, providerId: 'anthropic', model: 'm', premise: 'um farol solitário', confirmCost: true }).id);
    expect(sj.error).toBeNull();
    const storyId = (sj.result as { storyId: string }).storyId;
    expect(getStory(storyId).title).toBe('O farol que piscava');
    const storyPrompt = seen[1]!.messages[0]!.content;
    expect(storyPrompt).toContain('um farol solitário');
    expect(storyPrompt).toContain('NÃO COPIAR: nome do canal');
    const scenes = listScenes(storyId);
    expect(scenes).toHaveLength(3);
    for (const s of scenes) {
      expect(Math.abs(s.durationMs! - 2000)).toBeLessThan(250);
      expect(s.styleId).toBe(styleId);
      expect(s.cameraFx).toBe('zoom_out');
    }
    expect(references.getReference(ref.id).storyIds).toEqual([storyId]);

    // Biblioteca de skills: a análise somou 3 skills (a de categoria inválida foi descartada)
    const lib = skills.listSkills();
    expect(lib.map((s) => s.category).sort()).toEqual(['animacao', 'audio', 'design']);
    expect(references.getReference(ref.id).skillIds).toHaveLength(3);
    expect(seen[1]!.messages[0]!.content).not.toContain('Skills da biblioteca');
    // Re-analisar a MESMA referência não conta duas vezes
    await waitJob(references.startAnalysis({ id: ref.id, providerId: 'anthropic', model: 'm', confirmCost: true }).id);
    expect(skills.listSkills().every((s) => s.uses === 1)).toBe(true);
    expect(seen[2]!.messages[0]!.content).toContain('animacao: Corte seco a cada 2 s');
    // Uma segunda referência com a mesma técnica reforça em vez de duplicar
    const second = references.addFromFile(p.id, video);
    await waitJob(second.job.id);
    await waitJob(references.startAnalysis({ id: second.reference.id, providerId: 'anthropic', model: 'm', confirmCost: true }).id);
    const after = skills.listSkills();
    expect(after).toHaveLength(3);
    expect(after.every((s) => s.uses === 2)).toBe(true);

    // História só com skills (sem referência): a IA escolhe a duração
    const ids = after.map((s) => s.id);
    expect(() => references.startStory({ projectId: p.id, skillIds: [], providerId: 'anthropic', model: 'm', premise: 'x', confirmCost: true })).toThrow(/skill/);
    const kj = await waitJob(references.startStory({ projectId: p.id, skillIds: ids, providerId: 'anthropic', model: 'm', premise: 'um barco de papel', confirmCost: true }).id);
    expect(kj.error).toBeNull();
    const skillPrompt = seen[seen.length - 1]!.messages[0]!.content;
    expect(skillPrompt).toContain('# Skills da biblioteca a aplicar');
    expect(skillPrompt).toContain('Troque de plano a cada 2 s');
    expect(skillPrompt).not.toContain('Fórmula da referência');
    const kScenes = listScenes((kj.result as { storyId: string }).storyId);
    expect(kScenes.map((s) => s.durationMs)).toEqual([9000, 9000, 9000]);

    // Estilo a partir das skills de animação/design (áudio ignorado)
    const st = skills.styleFromSkills({ ids, name: 'Estilo das skills', projectId: null });
    expect(st.data.promptSuffix).toBe('high contrast palette');
    expect(st.data.defaultCameraFx).toBe('pan_right');
    expect(() => skills.styleFromSkills({ ids: [after.find((s) => s.category === 'audio')!.id], name: 'x' })).toThrow(/animação/);

    // Exportar e importar em outra biblioteca soma sem duplicar
    const json = skills.exportSkills([]);
    expect(skills.importSkills(json, normalizeSkillDrafts).imported).toBe(3);
    expect(skills.listSkills()).toHaveLength(3);

    references.deleteReference(ref.id, true);
    expect(references.listReferences(p.id)).toHaveLength(1);
    expect(getStory(storyId).id).toBe(storyId);
  }, 60_000);

  it('monta o pedido da história com as métricas a manter', () => {
    const metrics = { durationMs: 30_000, shots: [], speech: { words: 75, wordsPerMinute: 150, hookText: '' } } as unknown as ReferenceMetrics;
    const profile = normalizeProfile({ summary: 'x', structure: { ending: { loopsToStart: true } } });
    const prompt = buildStoryPrompt({ profile, metrics, premise: '', targetsMs: [3000, 27_000] });
    expect(prompt).toContain('exatamente 2');
    expect(prompt).toContain('cerca de 75 palavras');
    expect(prompt).toContain('fecha em loop');
  });
});
