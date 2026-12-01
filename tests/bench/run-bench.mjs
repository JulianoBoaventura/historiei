#!/usr/bin/env node
/**
 * Executa os planos gerados por plan.bench.test.ts e mede tempo, uso de CPU e RAM do FFmpeg.
 * Uso: node tests/bench/run-bench.mjs <pasta-dos-planos> [variante...] [--ffmpeg=caminho] [--durs=60,180] [--par=N]
 * Variantes: app (como o app faz), filtros (só o grafo de filtros, sem codificar),
 *            veryfast (libx264 -preset veryfast), nvenc, qsv, amf (encoders por GPU).
 * --par: trechos renderizados ao mesmo tempo (padrão 1). Planos antigos (um FFmpeg só) também rodam.
 * Resultado: uma linha JSON por medição e resultados.json na pasta dos planos.
 */
/* eslint-disable no-console -- script de terminal: imprime os resultados */
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { join, resolve } from 'node:path';

const VARIANTS = ['app', 'filtros', 'veryfast', 'nvenc', 'qsv', 'amf'];
const argv = process.argv.slice(2);
const dir = resolve(argv.find((a) => !a.startsWith('--') && !VARIANTS.includes(a)) ?? '.');
const variants = argv.filter((a) => VARIANTS.includes(a));
if (!variants.length) variants.push('app');
const opt = (k) => argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const ffmpeg = opt('ffmpeg') ?? 'ffmpeg';
const only = opt('durs')?.split(',').map(Number);
const par = Number(opt('par') ?? 1);

const HW = {
  nvenc: ['-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr'],
  qsv: ['-c:v', 'h264_qsv', '-preset', 'medium'],
  amf: ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'vbr_peak'],
};

/** Troca o encoder de um comando de vídeo; 'filtros' descarta a saída para medir só os filtros. */
function variantArgs(args, v) {
  const a = [...args];
  if (v === 'app') return a;
  const ci = a.indexOf('-c:v');
  if (v === 'filtros') return [...a.slice(0, a.indexOf('-map')), '-map', '[vout]', '-f', 'null', '-'];
  if (a[ci + 1] === 'libx264' && v === 'veryfast') { a[a.indexOf('-preset', ci) + 1] = 'veryfast'; return a; }
  // remove o bloco do encoder atual (até -b:v) e coloca o pedido
  const bi = a.indexOf('-b:v', ci);
  const pix = v === 'qsv' ? 'nv12' : 'yuv420p';
  const rest = a.slice(bi).filter((x, i, arr) => !(x === '-pix_fmt' || arr[i - 1] === '-pix_fmt' || x === '-profile:v' || arr[i - 1] === '-profile:v'));
  return [...a.slice(0, ci), ...(HW[v] ?? ['-c:v', 'libx264', '-preset', 'veryfast']), '-profile:v', 'high', '-pix_fmt', pix, ...rest];
}

function run(args, cwd) {
  return new Promise((res) => {
    const p = spawn(ffmpeg, ['-hide_banner', '-nostdin', '-y', '-benchmark', ...args], { cwd, windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-20000); });
    p.on('error', (e) => res({ code: -1, cpu: 0, rssMb: 0, tail: String(e) }));
    p.on('close', (code) => {
      const ut = Number(/utime=([\d.]+)s/.exec(err)?.[1] ?? 0);
      const st = Number(/stime=([\d.]+)s/.exec(err)?.[1] ?? 0);
      const rss = Number(/maxrss=(\d+)\s*(?:KiB|kB)/i.exec(err)?.[1] ?? 0);
      res({ code, cpu: ut + st, rssMb: rss / 1024, tail: code ? err.split('\n').slice(-8).join('\n') : '' });
    });
  });
}

async function pool(jobs, n) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, jobs.length)) }, async () => {
    while (i < jobs.length) { const k = i++; out[k] = await jobs[k](); }
  }));
  return out;
}

const plans = readdirSync(dir).filter((f) => /^plan_\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
  .filter((p) => !only || only.includes(p.durationSec)).sort((a, b) => a.durationSec - b.durationSec);
console.log(`Máquina: ${cpus()[0]?.model} · ${cpus().length} threads · ${(totalmem() / 2 ** 30).toFixed(1)} GB RAM · FFmpeg: ${ffmpeg} · paralelo: ${par}`);
const resPath = join(dir, 'resultados.json');
const results = existsSync(resPath) ? JSON.parse(readFileSync(resPath, 'utf8')) : [];
for (const p of plans) {
  for (const v of variants) {
    const t0 = Date.now();
    let rs;
    let out;
    if (p.segments) {
      // plano em trechos: os nomes são relativos à pasta da duração; a saída final fica nela também
      const cwd = existsSync(p.dir) ? p.dir : join(dir, `d${p.durationSec}`);
      const vids = p.segments.map((s) => () => run(variantArgs(s.args, v), cwd));
      const jobs = v === 'filtros' ? vids : [...vids, () => run(p.audio.args, cwd)];
      rs = await pool(jobs, par);
      out = join(cwd, `final_${v}.mp4`);
      if (v !== 'filtros' && rs.every((r) => r.code === 0)) rs.push(await run([...p.mux.args.slice(0, -1), out], cwd));
      for (const s of p.segments) rmSync(join(cwd, s.output), { force: true });
    } else {
      copyFileSync(join(dir, `subs_${p.durationSec}.ass`), join(dir, 'subs.ass'));
      out = join(dir, `out_${p.durationSec}_${v}.mp4`);
      const a = [...p.args];
      a[a.length - 1] = out;
      rs = [await run(v === 'app' ? a : variantArgs(a, v), dir)];
    }
    const wall = (Date.now() - t0) / 1000;
    const size = out && existsSync(out) ? statSync(out).size / 2 ** 20 : 0;
    if (out) rmSync(out, { force: true });
    const bad = rs.find((r) => r.code !== 0);
    const row = {
      durSec: p.durationSec, cenas: p.scenes, trechos: p.segments?.length ?? 1, paralelo: p.segments ? par : 1, variante: v, ok: !bad,
      segundos: +wall.toFixed(1), xTempoReal: +(wall / p.durationSec).toFixed(2),
      nucleosUsados: +(rs.reduce((x, r) => x + r.cpu, 0) / wall).toFixed(2),
      ramMbPorProcesso: Math.round(Math.max(...rs.map((r) => r.rssMb))), arquivoMb: +size.toFixed(1), quando: new Date().toISOString(),
    };
    results.push(row);
    writeFileSync(resPath, JSON.stringify(results, null, 2));
    console.log(JSON.stringify(row));
    if (bad) console.log(bad.tail);
  }
}
