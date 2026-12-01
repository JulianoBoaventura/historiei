import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Composition, RenderPreset } from '@shared/types';
import { buildRenderPlan, executePlan, planSegments, segmentParallelism, type MediaInfo } from '../../../src/main/services/render';
import { DEFAULT_TEXT_STYLE } from '../../../src/main/services/settings';
import { setupTestData } from './helpers';

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

const clip = (id: string, start: number, duration: number, extra: Record<string, unknown> = {}) => ({ id, assetId: id, start, duration, inPoint: 0, volume: 1, fadeInMs: 0, fadeOutMs: 0, ...extra });

function comp(videoClips: ReturnType<typeof clip>[], audio: ReturnType<typeof clip>[] = []): Composition {
  return {
    id: 'c', projectId: 'p', title: 't', presetId: 'x', width: 320, height: 568, fps: 30, background: '#000000', subtitleAssetId: null, styleId: null, createdAt: '', updatedAt: '',
    tracks: [
      { id: 'v', kind: 'video', name: 'V', muted: false, clips: videoClips },
      { id: 'a', kind: 'audio', name: 'A', muted: false, clips: audio },
    ],
  } as unknown as Composition;
}

describe('render em trechos', () => {
  it('corta só entre cenas e cobre a timeline inteira', () => {
    const c = comp(Array.from({ length: 20 }, (_, i) => clip(`i${i}`, i * 4000, 4000)));
    const segs = planSegments(c, 80_000, 30_000);
    expect(segs[0]!.start).toBe(0);
    expect(segs.at(-1)!.end).toBe(80_000);
    for (let i = 1; i < segs.length; i++) expect(segs[i]!.start).toBe(segs[i - 1]!.end);
    for (const s of segs) expect(s.start % 4000).toBe(0);
    expect(segs.map((s) => s.end)).toEqual([32_000, 64_000, 80_000]);
  });
  it('um clipe longo sem ponto de corte vira um trecho só', () => {
    expect(planSegments(comp([clip('v', 0, 120_000)]), 120_000, 30_000)).toEqual([{ start: 0, end: 120_000 }]);
  });
  it('soma dos quadros dos trechos é a do vídeo inteiro e cada trecho só abre as cenas dele', () => {
    const c = comp(Array.from({ length: 25 }, (_, i) => clip(`i${i}`, i * 3333, i === 24 ? 100_000 - 24 * 3333 : 3333)));
    const media = new Map<string, MediaInfo>(c.tracks[0]!.clips.map((k) => [k.assetId!, { path: `${k.assetId}.jpg`, kind: 'image', hasAudio: false }]));
    const preset = { id: 'x', label: 'x', width: 320, height: 568, fps: 30, videoBitrate: '2M', audioBitrate: '128k', maxDurationSec: null } as RenderPreset;
    const plan = buildRenderPlan({ composition: c, preset, media, style: null, captionStyle: {} as never, cues: [], loudnessNormalize: false, output: 'out.mp4', segmentMs: 20_000 });
    expect(plan.segments.reduce((n, s) => n + s.frames, 0)).toBe(3000);
    for (const s of plan.segments) expect(s.args.filter((a) => a === '-i').length).toBeLessThanOrEqual(7);
  });
  it('paralelismo: GPU roda mais trechos juntos que CPU', () => {
    expect(segmentParallelism({ kind: 'nvenc' }, 8)).toBeGreaterThanOrEqual(2);
    expect(segmentParallelism({ kind: 'cpu', preset: 'medium' }, 4)).toBe(1);
  });

  it.skipIf(!hasFfmpeg)('renderiza de verdade: duração, quadros e áudio corretos', async () => {
    const t = setupTestData();
    try {
      const dir = join(t.root, 'm');
      mkdirSync(dir);
      const ff = (...a: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
      ff('-f', 'lavfi', '-i', 'testsrc2=s=400x700', '-frames:v', '1', join(dir, 'a.jpg'));
      ff('-f', 'lavfi', '-i', 'sine=f=300:d=13', join(dir, 'n.mp3'));
      const c = comp(Array.from({ length: 5 }, (_, i) => clip('img', i * 2500, i === 4 ? 2700 : 2500, { fadeInMs: i ? 250 : 0, cameraFx: 'zoom_in' })), [clip('n', 0, 12_700)]);
      const media = new Map<string, MediaInfo>([
        ['img', { path: join(dir, 'a.jpg'), kind: 'image', hasAudio: false }],
        ['n', { path: join(dir, 'n.mp3'), kind: 'audio', hasAudio: true }],
      ]);
      const preset = { id: 'x', label: 'x', width: 320, height: 568, fps: 30, videoBitrate: '2M', audioBitrate: '128k', maxDurationSec: null } as RenderPreset;
      const out = join(t.root, 'final.mp4');
      const plan = buildRenderPlan({ composition: c, preset, media, style: null, captionStyle: DEFAULT_TEXT_STYLE, cues: [{ start: 0, end: 12_000, text: 'legenda' }], loudnessNormalize: true, output: out, segmentMs: 4000 });
      expect(plan.segments.length).toBeGreaterThan(1);
      const work = join(t.root, 'w');
      mkdirSync(work);
      await executePlan(plan, { work, parallel: 2 });
      const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,nb_read_frames:format=duration', '-of', 'json', out]).toString());
      const v = info.streams.find((s: { codec_type: string }) => s.codec_type === 'video');
      expect(info.streams.some((s: { codec_type: string }) => s.codec_type === 'audio')).toBe(true);
      expect(Number(v.nb_read_frames)).toBe(381);
      expect(Math.abs(Number(info.format.duration) - 12.7)).toBeLessThan(0.1);
    } finally {
      t.cleanup();
    }
  }, 60_000);

  it.skipIf(!hasFfmpeg)('corte forçado no meio de clipes dá o mesmo vídeo que o render único', async () => {
    const t = setupTestData();
    try {
      const dir = join(t.root, 'm');
      mkdirSync(dir);
      const ff = (...a: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
      ff('-f', 'lavfi', '-i', 'testsrc2=s=320x568:r=30:d=12', '-pix_fmt', 'yuv420p', join(dir, 'bg.mp4'));
      ff('-f', 'lavfi', '-i', 'mandelbrot=s=400x700', '-frames:v', '1', join(dir, 'a.jpg'));
      // vídeo de fundo de 12 s e, por cima, imagens de 1,5 s: nenhum ponto de corte limpo
      const c = comp([clip('bg', 0, 12_000)]);
      c.tracks.splice(1, 0, { id: 'v2', kind: 'video', name: 'V2', muted: false, clips: Array.from({ length: 8 }, (_, i) => clip('img', i * 1500, 1500, { cameraFx: 'zoom_in', fadeOutMs: 300 })) } as never);
      const media = new Map<string, MediaInfo>([
        ['bg', { path: join(dir, 'bg.mp4'), kind: 'video', hasAudio: false }],
        ['img', { path: join(dir, 'a.jpg'), kind: 'image', hasAudio: false }],
      ]);
      const preset = { id: 'x', label: 'x', width: 320, height: 568, fps: 30, videoBitrate: '4M', audioBitrate: '128k', maxDurationSec: null } as RenderPreset;
      const render = async (segmentMs: number, name: string) => {
        const plan = buildRenderPlan({ composition: c, preset, media, style: null, captionStyle: DEFAULT_TEXT_STYLE, cues: [], loudnessNormalize: false, output: join(t.root, name), segmentMs });
        const work = join(t.root, `w_${name}`);
        mkdirSync(work);
        await executePlan(plan, { work, parallel: 2 });
        return plan.segments.length;
      };
      expect(await render(1000, 'trechos.mp4')).toBeGreaterThan(1);
      expect(await render(60_000, 'unico.mp4')).toBe(1);
      // compara os dois vídeos quadro a quadro (PSNR médio alto = praticamente idênticos)
      const r = spawnSync('ffmpeg', ['-hide_banner', '-i', join(t.root, 'trechos.mp4'), '-i', join(t.root, 'unico.mp4'), '-lavfi', 'psnr', '-f', 'null', '-']);
      const avg = Number(/average:([\d.]+|inf)/.exec(r.stderr.toString())?.[1]?.replace('inf', '99'));
      expect(avg).toBeGreaterThan(30);
    } finally {
      t.cleanup();
    }
  }, 120_000);
});
