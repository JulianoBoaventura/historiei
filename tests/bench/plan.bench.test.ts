/**
 * Gera planos de render (argumentos FFmpeg) para timelines sintéticas de várias durações,
 * usando exatamente o mesmo buildRenderPlan do app (render em trechos). Não executa o FFmpeg: isso fica com
 * tests/bench/run-bench.mjs, para que os mesmos planos possam rodar em qualquer máquina.
 *
 * Variáveis: BENCH_MEDIA (pasta com img*.jpg, narr.mp3, music.mp3), BENCH_OUT, BENCH_DURS (s), BENCH_SPI (s por imagem).
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Composition, StylePreset } from '@shared/types';
import { buildRenderPlan, type MediaInfo } from '../../src/main/services/render';
import { RENDER_PRESETS } from '../../src/main/services/compositions';
import { BUILTIN_STYLES } from '../../src/main/services/styles';
import { wordsToCues } from '../../src/main/services/subtitles';

const MEDIA = process.env.BENCH_MEDIA ?? '';
const OUT = process.env.BENCH_OUT ?? '';
const DURS = (process.env.BENCH_DURS ?? '60,180,300,900,1800').split(',').map(Number);
const SPI = Number(process.env.BENCH_SPI ?? 4);

describe.skipIf(!MEDIA || !OUT)('planos de benchmark', () => {
  it('gera planos', () => {
    mkdirSync(OUT, { recursive: true });
    const imgs = readdirSync(MEDIA).filter((f) => /^img\d+\.jpg$/.test(f));
    const preset = RENDER_PRESETS.find((p) => p.id === 'tiktok')!;
    const b = BUILTIN_STYLES.find((s) => s.id === 'style_doc_cinematico')!;
    const style = { ...b, builtin: true, createdAt: '', updatedAt: '', data: b.data } as unknown as StylePreset;
    for (const D of DURS) {
      const total = D * 1000;
      const n = Math.max(1, Math.round(D / SPI));
      const per = Math.floor(total / n);
      const media = new Map<string, MediaInfo>();
      const fx = ['zoom_in', 'zoom_out', 'pan_right', 'pan_left', 'pan_up'] as const;
      const vclips = Array.from({ length: n }, (_, i) => {
        const id = `img${i}`;
        media.set(id, { path: join(MEDIA, imgs[i % imgs.length]!), kind: 'image', hasAudio: false });
        return { id: `c${i}`, assetId: id, start: i * per, duration: i === n - 1 ? total - i * per : per, inPoint: 0, volume: 1, fadeInMs: i ? 250 : 0, fadeOutMs: 0, cameraFx: fx[i % fx.length] };
      });
      media.set('narr', { path: join(MEDIA, 'narr.mp3'), kind: 'audio', hasAudio: true });
      media.set('music', { path: join(MEDIA, 'music.mp3'), kind: 'audio', hasAudio: true });
      const comp = {
        id: 'bench', projectId: 'p', title: `bench ${D}s`, presetId: 'tiktok', width: 1080, height: 1920, fps: 30, background: '#000000',
        subtitleAssetId: 'subs', styleId: style.id, createdAt: '', updatedAt: '',
        tracks: [
          { id: 't0', kind: 'video', name: 'V', muted: false, clips: vclips },
          { id: 't1', kind: 'text', name: 'T', muted: false, clips: [] },
          { id: 't2', kind: 'audio', name: 'N', muted: false, clips: [{ id: 'n', assetId: 'narr', start: 0, duration: total, inPoint: 0, volume: 1, fadeInMs: 0, fadeOutMs: 0 }] },
          { id: 't3', kind: 'audio', name: 'M', muted: false, clips: [{ id: 'm', assetId: 'music', start: 0, duration: Math.min(total, 300_000), inPoint: 0, volume: 0.18, fadeInMs: 500, fadeOutMs: 1500 }] },
        ],
      } as unknown as Composition;
      // ~2,5 palavras/s, como uma narração real
      const words = Array.from({ length: Math.floor(D * 2.5) }, (_, i) => ({ text: i % 7 === 0 ? `${1900 + (i % 100)}` : 'palavra', start: i * 400, end: i * 400 + 350 }));
      const cues = wordsToCues(words);
      const plan = buildRenderPlan({ composition: comp, preset, media, style, captionStyle: style.data.textStyle!, cues, loudnessNormalize: true, output: `out_${D}.mp4` });
      // Versões antigas do app (um FFmpeg só) devolvem { args, ass }: grava no formato antigo para comparar antes/depois.
      const legacy = plan as unknown as { args?: string[]; ass?: string | null };
      if (legacy.args) {
        writeFileSync(join(OUT, `plan_${D}.json`), JSON.stringify({ durationSec: D, scenes: n, args: legacy.args, totalMs: plan.totalMs }));
        writeFileSync(join(OUT, `subs_${D}.ass`), legacy.ass ?? '');
        continue;
      }
      // Cada duração ganha sua pasta (os nomes intermediários do plano são relativos a ela).
      const dir = join(OUT, `d${D}`);
      mkdirSync(dir, { recursive: true });
      for (const s of plan.segments) if (s.ass) writeFileSync(join(dir, s.assFile), s.ass);
      writeFileSync(join(dir, plan.mux.listFile), plan.mux.list);
      writeFileSync(join(OUT, `plan_${D}.json`), JSON.stringify({ durationSec: D, scenes: n, dir, ...plan }));
    }
  });
});
