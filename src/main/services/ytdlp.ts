import { execFile, spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { app } from 'electron';
import { AppError } from '../core/errors';
import { getSettings } from './settings';
import { resolveBinary } from './ffmpeg';

/**
 * yt-dlp: baixa vídeos de páginas (YouTube, TikTok, Instagram, Vimeo...) para a
 * análise de referência. Procurado em: caminho configurado → pasta "ffmpeg" do
 * instalador (yt-dlp.exe ao lado do ffmpeg.exe) → PATH. Sempre sem shell.
 */
export function resolveYtDlp(): string {
  const configured = getSettings().ytDlpPath;
  if (configured && existsSync(configured)) return configured;
  const exe = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  const bundled = app.isPackaged ? join(process.resourcesPath, 'ffmpeg', exe) : join(app.getAppPath(), 'resources', 'ffmpeg', exe);
  if (existsSync(bundled)) return bundled;
  return 'yt-dlp';
}

export function ytDlpHint(): string {
  return 'Para baixar por link de YouTube, TikTok, Instagram etc. o HISTORIEI usa o yt-dlp (gratuito): baixe o yt-dlp.exe em https://github.com/yt-dlp/yt-dlp/releases e informe o caminho na tela Vídeos de referência → Configurar yt-dlp (ou coloque-o no PATH). Links diretos para arquivos .mp4 funcionam sem ele, e você também pode importar um arquivo do computador.';
}

export function ytDlpVersion(): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(resolveYtDlp(), ['--version'], { timeout: 15_000, windowsHide: true }, (err, stdout) => {
      if (err) reject(new AppError('NOT_CONFIGURED', 'yt-dlp não encontrado.', { hint: ytDlpHint() }));
      else resolve(`yt-dlp ${stdout.trim()}`);
    });
  });
}

export interface YtDlpResult {
  videoFile: string;
  infoFile: string | null;
  subtitleFile: string | null;
}

const COOKIE_BROWSERS = ['firefox', 'edge', 'chrome', 'brave', 'opera'] as const;

function cookieArgs(): string[] {
  const b = getSettings().ytDlpCookiesBrowser;
  return (COOKIE_BROWSERS as readonly string[]).includes(b) ? ['--cookies-from-browser', b] : [];
}

const VIDEO_FILE = /^video\.(mp4|webm|mkv|mov|m4v)$/i;

function findOutputs(dir: string): YtDlpResult | null {
  const files = existsSync(dir) ? readdirSync(dir) : [];
  const video = files.find((f) => VIDEO_FILE.test(f));
  if (!video) return null;
  const info = files.find((f) => f.endsWith('.info.json'));
  const subs = files.filter((f) => f.endsWith('.vtt')).sort((a, b) => (/\.pt/.test(b) ? 1 : 0) - (/\.pt/.test(a) ? 1 : 0));
  return { videoFile: join(dir, video), infoFile: info ? join(dir, info) : null, subtitleFile: subs[0] ? join(dir, subs[0]) : null };
}

function runOnce(args: string[], opts: { signal?: AbortSignal; onProgress?: (f: number) => void }): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(resolveYtDlp(), args, { windowsHide: true });
    let stderr = '';
    let buf = '';
    proc.stdout.on('data', (d: Buffer) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n|\r/);
      buf = lines.pop() ?? '';
      for (const l of lines) {
        const m = l.match(/\[download\]\s+([0-9.]+)%/);
        if (m) opts.onProgress?.(Math.min(1, Number(m[1]) / 100));
      }
    });
    proc.stderr.on('data', (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-6000);
    });
    const onAbort = () => proc.kill('SIGKILL');
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    proc.on('error', (err) => {
      opts.signal?.removeEventListener('abort', onAbort);
      reject(new AppError('NOT_CONFIGURED', 'Não foi possível iniciar o yt-dlp.', { hint: ytDlpHint(), cause: err }));
    });
    proc.on('close', (code) => {
      opts.signal?.removeEventListener('abort', onAbort);
      if (opts.signal?.aborted) return reject(new AppError('CANCELLED', 'Download cancelado.'));
      resolve({ code, stderr });
    });
  });
}

/** Baixa o vídeo (até 1080p), as informações e, quando houver, a legenda (pt/en/es) para `dir`. */
export async function downloadWithYtDlp(url: string, dir: string, opts: { signal?: AbortSignal; onProgress?: (f: number) => void } = {}): Promise<YtDlpResult> {
  const ffmpeg = resolveBinary('ffmpeg');
  const base = [
    '--no-playlist',
    '--newline',
    '--no-color',
    '--restrict-filenames',
    '-f',
    'bv*[height<=1080]+ba/b[height<=1080]/bv*+ba/b',
    '--merge-output-format',
    'mp4',
    '--max-filesize',
    '2G',
    '--write-info-json',
    '-o',
    join(dir, 'video.%(ext)s'),
    ...(ffmpeg !== 'ffmpeg' ? ['--ffmpeg-location', dirname(ffmpeg)] : []),
    ...cookieArgs(),
  ];
  const subs = ['--write-subs', '--write-auto-subs', '--sub-langs', 'pt.*,en.*,es.*', '--sub-format', 'vtt'];
  // 1ª tentativa com legendas; se falhar sem vídeo (ex.: limite de legendas), tenta só o vídeo.
  let r = await runOnce([...base, ...subs, '--', url], opts);
  let out = findOutputs(dir);
  if (!out) {
    r = await runOnce([...base, '--', url], opts);
    out = findOutputs(dir);
  }
  if (!out) {
    const last = r.stderr.trim().split('\n').filter((l) => /ERROR/.test(l)).slice(-2).join(' ') || r.stderr.trim().split('\n').slice(-2).join(' ');
    throw new AppError('PROVIDER_ERROR', 'Não foi possível baixar o vídeo deste link.', {
      hint: `${last ? `yt-dlp: ${last.slice(0, 400)}. ` : ''}${loginHint(last)}`,
    });
  }
  return out;
}

/** Instagram/TikTok/Facebook costumam bloquear downloads anônimos: orienta o uso de cookies do navegador. */
export function loginHint(err: string): string {
  const needsLogin = /login|log in|cookies|rate-limit|not available|private|authentication|429/i.test(err);
  const usingCookies = getSettings().ytDlpCookiesBrowser;
  if (needsLogin && !usingCookies)
    return 'O site pediu login. Em Vídeos de referência → Configurar yt-dlp, escolha o navegador em que você já está logado (o Firefox é o mais confiável no Windows) e tente de novo — ou baixe o arquivo e use "Importar arquivo".';
  if (needsLogin)
    return `O site recusou mesmo com os cookies do ${usingCookies}. Abra o link nesse navegador para confirmar que está logado (e feche o navegador antes de tentar, no caso do Chrome/Edge), ou baixe o arquivo e use "Importar arquivo".`;
  return 'Confira se o vídeo é público e se o link está completo. Se não der certo, baixe o arquivo e use "Importar arquivo".';
}
