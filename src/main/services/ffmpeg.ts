import { spawn, execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
import { AppError } from '../core/errors';
import type { HwVideoEncoder } from '@shared/types';
import { getSettings } from './settings';

/**
 * Localiza FFmpeg/FFprobe na ordem:
 * 1. Caminho configurado pelo usuário;
 * 2. Binário empacotado com o instalador (resources/ffmpeg);
 * 3. PATH do sistema.
 * Os processos são sempre iniciados com argumentos em array (sem shell), evitando injeção.
 */
export function resolveBinary(name: 'ffmpeg' | 'ffprobe'): string {
  const s = getSettings();
  const configured = name === 'ffmpeg' ? s.ffmpegPath : s.ffprobePath;
  if (configured && existsSync(configured)) return configured;
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const bundled = app.isPackaged ? join(process.resourcesPath, 'ffmpeg', exe) : join(app.getAppPath(), 'resources', 'ffmpeg', exe);
  if (existsSync(bundled)) return bundled;
  return name; // PATH
}

export function ffmpegVersion(name: 'ffmpeg' | 'ffprobe' = 'ffmpeg'): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(resolveBinary(name), ['-version'], { timeout: 10_000, windowsHide: true }, (err, stdout) => {
      if (err) reject(new AppError('FFMPEG', `${name} não encontrado ou não executável.`, { hint: ffmpegHint() }));
      else resolve(stdout.split('\n')[0]?.trim() ?? '');
    });
  });
}

export function ffmpegHint(): string {
  return 'Instale o FFmpeg (https://ffmpeg.org/download.html) ou informe o caminho do ffmpeg.exe/ffprobe.exe em Configurações → Mídia. Se o FFmpeg for incluído no build, ele fica na pasta ffmpeg da instalação e é encontrado automaticamente.';
}

export interface ProbeResult {
  durationMs: number | null;
  width: number | null;
  height: number | null;
  hasVideo: boolean;
  hasAudio: boolean;
  formatName: string;
}

export function probe(file: string): Promise<ProbeResult> {
  return new Promise((resolve, reject) => {
    execFile(
      resolveBinary('ffprobe'),
      ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
      { timeout: 30_000, windowsHide: true, maxBuffer: 10 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return reject(new AppError('FFMPEG', 'Não foi possível analisar o arquivo de mídia.', { hint: ffmpegHint(), cause: err }));
        try {
          const j = JSON.parse(stdout) as {
            format?: { duration?: string; format_name?: string };
            streams?: Array<{ codec_type?: string; width?: number; height?: number; duration?: string; codec_name?: string }>;
          };
          const v = j.streams?.find((s) => s.codec_type === 'video' && s.codec_name !== 'mjpeg' && s.codec_name !== 'png');
          const img = j.streams?.find((s) => s.codec_type === 'video');
          const a = j.streams?.find((s) => s.codec_type === 'audio');
          const dur = Number(j.format?.duration ?? v?.duration ?? a?.duration);
          resolve({
            durationMs: Number.isFinite(dur) && dur > 0 ? Math.round(dur * 1000) : null,
            width: (v ?? img)?.width ?? null,
            height: (v ?? img)?.height ?? null,
            hasVideo: Boolean(v),
            hasAudio: Boolean(a),
            formatName: j.format?.format_name ?? '',
          });
        } catch (e) {
          reject(new AppError('FFMPEG', 'Saída inválida do ffprobe.', { cause: e }));
        }
      },
    );
  });
}

/**
 * Executa o FFmpeg com progresso (via -progress pipe:1) e cancelamento.
 * totalMs permite calcular a fração concluída.
 */
export function runFfmpeg(
  args: string[],
  opts: { signal?: AbortSignal; totalMs?: number; onProgress?: (fraction: number) => void; cwd?: string } = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(resolveBinary('ffmpeg'), ['-hide_banner', '-nostdin', '-y', '-progress', 'pipe:1', '-nostats', ...args], {
      windowsHide: true,
      cwd: opts.cwd,
    });
    let stderr = '';
    let buf = '';
    proc.stdout.on('data', (d: Buffer) => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const m = line.match(/^out_time_(?:us|ms)=(\d+)/);
        if (m && opts.totalMs && opts.onProgress) {
          const us = Number(m[1]);
          opts.onProgress(Math.min(0.999, us / 1000 / opts.totalMs));
        }
      }
    });
    proc.stderr.on('data', (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-8000);
    });
    const onAbort = () => proc.kill('SIGKILL');
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    proc.on('error', (err) => {
      opts.signal?.removeEventListener('abort', onAbort);
      reject(new AppError('FFMPEG', 'Não foi possível iniciar o FFmpeg.', { hint: ffmpegHint(), cause: err }));
    });
    proc.on('close', (code) => {
      opts.signal?.removeEventListener('abort', onAbort);
      if (opts.signal?.aborted) return reject(new AppError('CANCELLED', 'Renderização cancelada.'));
      if (code === 0) return resolve();
      const lastLines = stderr.trim().split('\n').slice(-6).join('\n');
      reject(new AppError('FFMPEG', `FFmpeg terminou com erro (código ${code}).`, { details: { stderr: lastLines } }));
    });
  });
}

/**
 * Executa o FFmpeg e devolve a saída completa (stdout binário + stderr em texto),
 * para filtros de análise (scene/showinfo, silencedetect) e quadros brutos.
 * Limites de memória evitam estouro com vídeos longos.
 */
export function runFfmpegCollect(
  args: string[],
  opts: { signal?: AbortSignal; maxStdoutBytes?: number; timeoutMs?: number } = {},
): Promise<{ stdout: Buffer; stderr: string }> {
  const maxOut = opts.maxStdoutBytes ?? 64 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    const proc = spawn(resolveBinary('ffmpeg'), ['-hide_banner', '-nostdin', '-y', ...args], { windowsHide: true });
    const out: Buffer[] = [];
    let outBytes = 0;
    let stderr = '';
    proc.stdout.on('data', (d: Buffer) => {
      if (outBytes + d.length <= maxOut) {
        out.push(d);
        outBytes += d.length;
      }
    });
    proc.stderr.on('data', (d: Buffer) => {
      if (stderr.length < 20 * 1024 * 1024) stderr += d.toString();
    });
    const timer = opts.timeoutMs ? setTimeout(() => proc.kill('SIGKILL'), opts.timeoutMs) : null;
    const onAbort = () => proc.kill('SIGKILL');
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    const done = () => {
      if (timer) clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
    };
    proc.on('error', (err) => {
      done();
      reject(new AppError('FFMPEG', 'Não foi possível iniciar o FFmpeg.', { hint: ffmpegHint(), cause: err }));
    });
    proc.on('close', (code) => {
      done();
      if (opts.signal?.aborted) return reject(new AppError('CANCELLED', 'Operação cancelada.'));
      if (code === 0) return resolve({ stdout: Buffer.concat(out), stderr });
      const lastLines = stderr.trim().split('\n').slice(-6).join('\n');
      reject(new AppError('FFMPEG', `FFmpeg terminou com erro (código ${code}).`, { details: { stderr: lastLines } }));
    });
  });
}

/* --------------------------- Aceleração por hardware --------------------------- */

export const HW_ENCODERS: Array<{ id: HwVideoEncoder; codec: string; label: string }> = [
  { id: 'nvenc', codec: 'h264_nvenc', label: 'NVIDIA NVENC' },
  { id: 'qsv', codec: 'h264_qsv', label: 'Intel Quick Sync' },
  { id: 'amf', codec: 'h264_amf', label: 'AMD AMF' },
];

let hwCache: { bin: string; result: Promise<HwVideoEncoder[]> } | null = null;

/**
 * Descobre quais encoders H.264 por GPU funcionam nesta máquina. Não basta o FFmpeg
 * listar o encoder: é preciso driver e placa compatíveis, então cada um é testado
 * codificando alguns quadros. O resultado fica em cache enquanto o caminho do FFmpeg não mudar.
 */
export function detectHwEncoders(force = false): Promise<HwVideoEncoder[]> {
  const bin = resolveBinary('ffmpeg');
  if (!force && hwCache?.bin === bin) return hwCache.result;
  const test = (codec: string, pixFmt: string) =>
    new Promise<boolean>((resolve) => {
      execFile(
        bin,
        ['-hide_banner', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=640x360:r=30:d=0.2', '-pix_fmt', pixFmt, '-c:v', codec, '-f', 'null', '-'],
        { timeout: 20_000, windowsHide: true },
        (err) => resolve(!err),
      );
    });
  const result = (async () => {
    const ok: HwVideoEncoder[] = [];
    for (const e of HW_ENCODERS) if (await test(e.codec, e.id === 'qsv' ? 'nv12' : 'yuv420p')) ok.push(e.id);
    return ok;
  })();
  hwCache = { bin, result };
  return result;
}
