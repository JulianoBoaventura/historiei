#!/usr/bin/env node
/**
 * Benchmark completo do motor de render, em um comando: npm run bench:render -- [--durs=60,180] [--ffmpeg=caminho]
 * 1) gera mídia sintética (20 imagens 1080×1920, narração e trilha) com o FFmpeg;
 * 2) monta os planos com o buildRenderPlan do app (vitest + vitest.bench.mts);
 * 3) mede: CPU (libx264 medium, como o app faz sem GPU), CPU rápida (veryfast) e cada encoder de GPU que funcionar.
 * Resultados: <pasta>/planos/resultados.json (a pasta é impressa no início).
 */
/* eslint-disable no-console -- script de terminal: imprime os resultados */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const args = process.argv.slice(2);
const opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const ffmpeg = opt('ffmpeg') ?? 'ffmpeg';
const durs = opt('durs') ?? '60,180,300,900,1800';
const base = resolve(opt('out') ?? join(tmpdir(), 'historiei-bench'));
const media = join(base, 'midia');
const plans = join(base, 'planos');
mkdirSync(media, { recursive: true });
console.log(`Pasta do benchmark: ${base}`);

const ff = (...a) => execFileSync(ffmpeg, ['-hide_banner', '-v', 'error', '-y', ...a], { stdio: 'inherit' });
for (let i = 0; i < 20; i++) {
  const f = join(media, `img${i}.jpg`);
  if (!existsSync(f)) ff('-f', 'lavfi', '-i', `mandelbrot=s=1080x1920:start_scale=${i + 1}.0`, '-frames:v', '1', '-q:v', '3', f);
}
if (!existsSync(join(media, 'narr.mp3'))) ff('-f', 'lavfi', '-i', 'sine=f=220:d=1800', '-c:a', 'libmp3lame', '-b:a', '128k', join(media, 'narr.mp3'));
if (!existsSync(join(media, 'music.mp3'))) ff('-f', 'lavfi', '-i', 'sine=f=440:d=300', '-c:a', 'libmp3lame', '-b:a', '128k', join(media, 'music.mp3'));

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const gen = spawnSync(npx, ['vitest', 'run', '--config', 'vitest.bench.mts', 'tests/bench'], {
  cwd: root, stdio: 'inherit', shell: process.platform === 'win32',
  env: { ...process.env, BENCH_MEDIA: media, BENCH_OUT: plans, BENCH_DURS: durs },
});
if (gen.status !== 0) process.exit(gen.status ?? 1);

const works = (codec, pix) => spawnSync(ffmpeg, ['-hide_banner', '-v', 'error', '-f', 'lavfi', '-i', 'color=s=640x360:d=0.2', '-pix_fmt', pix, '-c:v', codec, '-f', 'null', '-']).status === 0;
const gpus = [['nvenc', 'h264_nvenc', 'yuv420p'], ['qsv', 'h264_qsv', 'nv12'], ['amf', 'h264_amf', 'yuv420p']].filter(([, c, p]) => works(c, p)).map(([id]) => id);
console.log(`Encoders de GPU que funcionam aqui: ${gpus.join(', ') || 'nenhum'}`);
const cores = availableParallelism();
const run = (variants, par) =>
  spawnSync(process.execPath, [join(here, 'run-bench.mjs'), plans, ...variants, `--ffmpeg=${ffmpeg}`, `--par=${par}`], { stdio: 'inherit' });
run(['app', 'veryfast'], Math.max(1, Math.min(3, Math.floor(cores / 6))));
if (gpus.length) run(gpus, Math.max(2, Math.min(4, Math.floor(cores / 3))));
console.log(`Pronto. Resultados em ${join(plans, 'resultados.json')}`);
