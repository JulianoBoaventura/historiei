import { mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import type { Asset, Clip, Composition, RenderPreset, StylePreset, TextStyle, CameraFx, CpuEncoderPreset, HwVideoEncoder } from '@shared/types';
import { AppError } from '../core/errors';
import { newId } from '../core/ids';
import { enqueue } from '../core/jobs';
import { getPaths } from '../core/paths';
import { log } from '../core/logger';
import { assetPath, getAsset, projectMediaDir, registerAsset } from './assets';
import { compositionDuration, getComposition, getPreset } from './compositions';
import { getSettings } from './settings';
import { getStyle } from './styles';
import { readSubtitleDoc, type Cue } from './subtitles';
import { detectHwEncoders, HW_ENCODERS, probe, runFfmpeg } from './ffmpeg';

/* ------------------------------- ASS (legendas) ------------------------------- */

export function hexToAss(hex: string, alpha = 0): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const h = m ? m[1]! : 'FFFFFF';
  const r = h.slice(0, 2);
  const g = h.slice(2, 4);
  const b = h.slice(4, 6);
  return `&H${alpha.toString(16).padStart(2, '0').toUpperCase()}${b}${g}${r}`.toUpperCase();
}

function assTime(ms: number): string {
  const cs = Math.round(ms / 10);
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

function alignment(st: TextStyle): number {
  const col = st.align === 'left' ? 1 : st.align === 'right' ? 3 : 2;
  const row = st.position === 'bottom' ? 0 : st.position === 'middle' ? 3 : 6;
  return col + row;
}

export function escapeAssText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/[{}]/g, '').replace(/\r?\n/g, '\\N');
}

/** Destaca números e palavras entre *asteriscos* com a cor de destaque. */
export function highlightAss(text: string, st: TextStyle): string {
  const hl = st.highlightColor ? hexToAss(st.highlightColor) : null;
  const base = escapeAssText(st.uppercase ? text.toUpperCase() : text);
  if (!hl) return base.replace(/\*([^*]+)\*/g, '$1');
  return base
    .replace(/\*([^*]+)\*/g, `{\\c${hl}&}$1{\\r}`)
    .replace(/(^|[\s(])([+\-−]?\d[\d.,:%]*)(?=$|[\s).,!?])/g, `$1{\\c${hl}&}$2{\\r}`);
}

function styleLine(name: string, st: TextStyle, W: number, H: number): string {
  const marginV = st.position === 'bottom' ? Math.round(H * 0.2) : st.position === 'top' ? Math.round(H * 0.12) : 0;
  const marginLR = Math.round(W * 0.08);
  return [
    `Style: ${name}`,
    st.fontFamily.replace(/,/g, ' '),
    Math.round(st.fontSize),
    hexToAss(st.color),
    hexToAss(st.color),
    hexToAss(st.outlineColor),
    hexToAss('#000000', st.shadow ? 0x60 : 0xff),
    -1, // bold
    0,
    0,
    0,
    100,
    100,
    0,
    0,
    1, // borda + sombra
    st.outlineWidth,
    st.shadow ? 3 : 0,
    alignment(st),
    marginLR,
    marginLR,
    marginV,
    1,
  ].join(',');
}

export function buildAss(opts: {
  width: number;
  height: number;
  captionStyle: TextStyle;
  cues: Cue[];
  textClips: Array<{ start: number; end: number; text: string; style: TextStyle }>;
}): string {
  const styles = [styleLine('Legenda', opts.captionStyle, opts.width, opts.height)];
  opts.textClips.forEach((t, i) => styles.push(styleLine(`Texto${i}`, t.style, opts.width, opts.height)));
  const events: string[] = [];
  for (const c of opts.cues) {
    if (c.end <= c.start || !c.text.trim()) continue;
    events.push(`Dialogue: 0,${assTime(c.start)},${assTime(c.end)},Legenda,,0,0,0,,${highlightAss(c.text, opts.captionStyle)}`);
  }
  opts.textClips.forEach((t, i) => {
    events.push(`Dialogue: 1,${assTime(t.start)},${assTime(t.end)},Texto${i},,0,0,0,,${highlightAss(t.text, t.style)}`);
  });
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${opts.width}`,
    `PlayResY: ${opts.height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ...styles,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    '',
  ].join('\n');
}

/* ------------------------------ Plano do FFmpeg ------------------------------ */

export interface MediaInfo {
  path: string;
  kind: Asset['kind'];
  hasAudio: boolean;
}

const sec = (ms: number) => (ms / 1000).toFixed(3);

export function cameraExpr(fx: CameraFx | undefined, frames: number): { z: string; x: string; y: string } {
  const N = Math.max(1, frames);
  const cx = 'iw/2-(iw/zoom/2)';
  const cy = 'ih/2-(ih/zoom/2)';
  switch (fx) {
    case 'zoom_in':
      return { z: `1+0.15*on/${N}`, x: cx, y: cy };
    case 'zoom_out':
      return { z: `1.15-0.15*on/${N}`, x: cx, y: cy };
    case 'pan_left':
      return { z: '1.15', x: `(iw-iw/zoom)*(1-on/${N})`, y: cy };
    case 'pan_right':
      return { z: '1.15', x: `(iw-iw/zoom)*on/${N}`, y: cy };
    case 'pan_up':
      return { z: '1.15', x: cx, y: `(ih-ih/zoom)*(1-on/${N})` };
    case 'pan_down':
      return { z: '1.15', x: cx, y: `(ih-ih/zoom)*on/${N}` };
    case 'shake':
      return { z: '1.1', x: `${cx}+sin(on*1.7)*iw*0.006`, y: `${cy}+cos(on*2.3)*ih*0.006` };
    default:
      return { z: '1', x: '0', y: '0' };
  }
}

export function finishFilters(style: StylePreset | null): string[] {
  if (!style) return [];
  const f = style.data.finish;
  const out: string[] = [];
  if (f.saturation !== 1 || f.contrast !== 1) out.push(`eq=saturation=${f.saturation.toFixed(2)}:contrast=${f.contrast.toFixed(2)}`);
  if (f.warmth !== 0) {
    // "Calor" direto em YUV (V = vermelho, U = azul) via tabela: ~30x mais rápido que colorbalance,
    // que convertia cada quadro para RGB em ponto flutuante e dominava o tempo de render.
    const k = (f.warmth * 6).toFixed(2);
    out.push(`lutyuv=u='clip(val-${k},minval,maxval)':v='clip(val+${k},minval,maxval)'`);
  }
  if (f.vignette > 0) out.push(`vignette=angle=${(0.15 + 0.6 * f.vignette).toFixed(3)}`);
  if (f.grain > 0) out.push(`noise=alls=${Math.round(f.grain * 30)}:allf=t`);
  return out;
}

/** Encoder de vídeo efetivo de um render: CPU (libx264) ou uma GPU. */
export type VideoEncoder = { kind: 'cpu'; preset: CpuEncoderPreset } | { kind: HwVideoEncoder };

const CPU_PRESETS: CpuEncoderPreset[] = ['medium', 'fast', 'veryfast'];

/** Argumentos de codificação H.264 com taxa limitada (mesma taxa/teto em todos os encoders). */
export function videoCodecArgs(enc: VideoEncoder, bitrate: string): string[] {
  const rate = ['-b:v', bitrate, '-maxrate', bitrate, '-bufsize', `${parseInt(bitrate, 10) * 2}M`];
  switch (enc.kind) {
    case 'nvenc':
      return ['-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', ...rate, '-profile:v', 'high', '-pix_fmt', 'yuv420p'];
    case 'qsv':
      return ['-c:v', 'h264_qsv', '-preset', 'medium', ...rate, '-profile:v', 'high', '-pix_fmt', 'nv12'];
    case 'amf':
      return ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'vbr_peak', ...rate, '-profile:v', 'high', '-pix_fmt', 'yuv420p'];
    default: {
      const preset = CPU_PRESETS.includes(enc.preset) ? enc.preset : 'medium';
      return ['-c:v', 'libx264', '-preset', preset, '-profile:v', 'high', '-pix_fmt', 'yuv420p', ...rate];
    }
  }
}

export function encoderLabel(enc: VideoEncoder): string {
  return enc.kind === 'cpu' ? `CPU (libx264, ${enc.preset})` : (HW_ENCODERS.find((e) => e.id === enc.kind)?.label ?? enc.kind);
}

/** Escolhe o encoder conforme Configurações → Mídia. Em 'auto', usa a primeira GPU que funcionar. */
export async function chooseEncoder(): Promise<VideoEncoder> {
  const r = getSettings().render ?? { encoder: 'auto', cpuPreset: 'medium' };
  const cpu: VideoEncoder = { kind: 'cpu', preset: CPU_PRESETS.includes(r.cpuPreset) ? r.cpuPreset : 'medium' };
  if (r.encoder === 'cpu') return cpu;
  const available = await detectHwEncoders().catch(() => [] as HwVideoEncoder[]);
  if (r.encoder === 'auto') return available[0] ? { kind: available[0] } : cpu;
  return available.includes(r.encoder as HwVideoEncoder) ? { kind: r.encoder as HwVideoEncoder } : cpu;
}

/** Trecho da timeline renderizado por um processo FFmpeg próprio. */
export interface Segment {
  start: number;
  end: number;
}

/** Duração-alvo de cada trecho: limita a memória (poucas cenas por processo) e permite paralelizar. */
export const SEGMENT_TARGET_MS = 30_000;

/**
 * Divide a timeline em trechos de ~targetMs, de preferência onde nenhum clipe de vídeo/imagem
 * atravessa o corte (o resultado fica idêntico ao de um render único). Legendas e textos
 * são recortados por trecho, então podem atravessar cortes. Um clipe único sem nada por cima
 * não tem pontos de corte e vira um trecho só.
 */
export function planSegments(comp: Pick<Composition, 'tracks'>, totalMs: number, targetMs = SEGMENT_TARGET_MS): Segment[] {
  const vclips = comp.tracks.filter((t) => t.kind === 'video' && !t.muted).flatMap((t) => t.clips);
  const cuts = [...new Set(vclips.flatMap((c) => [c.start, c.start + c.duration]))].filter((t) => t > 0 && t < totalMs).sort((a, b) => a - b);
  const crosses = (t: number) => vclips.some((c) => c.start < t && c.start + c.duration > t);
  const out: Segment[] = [];
  let s = 0;
  for (const t of cuts) {
    // Corte limpo quando possível; sem corte limpo por muito tempo (ex.: um vídeo de fundo longo
    // sob várias imagens), corta mesmo assim: o trecho seguinte continua os clipes do ponto exato.
    // Isso também mantém a linha de comando de cada FFmpeg curta (o Windows limita a 32.767 caracteres).
    if (t - s >= targetMs && totalMs - t >= targetMs / 3 && (!crosses(t) || t - s >= targetMs * 4)) {
      out.push({ start: s, end: t });
      s = t;
    }
  }
  out.push({ start: s, end: totalMs });
  return out;
}

export interface SegmentPlan extends Segment {
  args: string[];
  /** Conteúdo do arquivo de legendas deste trecho (gravado em assFile, na pasta de trabalho). */
  ass: string | null;
  assFile: string;
  output: string;
  frames: number;
}

export interface RenderPlan {
  totalMs: number;
  segments: SegmentPlan[];
  /** Mixagem de todo o áudio num arquivo só (rápido: poucas entradas). */
  audio: { args: string[]; output: string };
  /** Junta os trechos de vídeo (sem recodificar) com o áudio. */
  mux: { args: string[]; listFile: string; list: string };
}

/**
 * Plano de render em trechos: cada trecho de vídeo é um FFmpeg independente (com só as cenas dele),
 * o áudio é mixado à parte e no fim tudo é unido por cópia de fluxo. Antes era um único FFmpeg com
 * todas as cenas abertas ao mesmo tempo, o que fazia a memória crescer com a duração do vídeo.
 * Nomes de arquivo intermediários são relativos à pasta de trabalho (cwd do FFmpeg).
 */
export function buildRenderPlan(input: {
  composition: Composition;
  preset: RenderPreset;
  media: Map<string, MediaInfo>;
  style: StylePreset | null;
  captionStyle: TextStyle;
  cues: Cue[];
  loudnessNormalize: boolean;
  output: string;
  encoder?: VideoEncoder;
  segmentMs?: number;
}): RenderPlan {
  const { composition: comp, preset, media } = input;
  const totalMs = compositionDuration(comp);
  if (totalMs <= 0) throw new AppError('VALIDATION', 'A timeline está vazia. Adicione clipes antes de renderizar.');
  const need = (id: string | null) => {
    if (!id) throw new AppError('VALIDATION', 'Clipe sem arquivo de mídia.');
    const m = media.get(id);
    if (!m) throw new AppError('NOT_FOUND', 'Um arquivo usado na timeline não foi encontrado.', { details: { assetId: id } });
    return m;
  };
  const textClips = comp.tracks
    .filter((t) => t.kind === 'text' && !t.muted)
    .flatMap((t) => t.clips)
    .filter((c) => c.text)
    .map((c) => ({ start: c.start, end: c.start + c.duration, text: c.text!, style: c.textStyle ?? input.captionStyle }));
  const encoder = input.encoder ?? { kind: 'cpu', preset: 'medium' };
  const segments = planSegments(comp, totalMs, input.segmentMs).map((seg, i) =>
    buildSegment({ ...input, need, textClips, encoder, seg, index: i }),
  );
  const audio = buildAudio({ comp, need, totalMs, loudnessNormalize: input.loudnessNormalize, audioBitrate: preset.audioBitrate });
  const list = segments.map((s) => `file '${s.output}'`).join('\n') + '\n';
  const mux = {
    listFile: 'segments.txt',
    list,
    args: ['-f', 'concat', '-safe', '0', '-i', 'segments.txt', '-i', audio.output, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-movflags', '+faststart', '-t', sec(totalMs), input.output],
  };
  return { totalMs, segments, audio, mux };
}

function buildSegment(input: {
  composition: Composition;
  preset: RenderPreset;
  style: StylePreset | null;
  captionStyle: TextStyle;
  cues: Cue[];
  need: (id: string | null) => MediaInfo;
  textClips: Array<{ start: number; end: number; text: string; style: TextStyle }>;
  encoder: VideoEncoder;
  seg: Segment;
  index: number;
}): SegmentPlan {
  const { composition: comp, preset, seg } = input;
  const W = preset.width;
  const H = preset.height;
  const fps = preset.fps;
  // Quadros contados na grade absoluta: a soma dos trechos é exatamente a do vídeo inteiro.
  const frames = Math.max(1, Math.round((seg.end * fps) / 1000) - Math.round((seg.start * fps) / 1000));
  const durMs = seg.end - seg.start;
  const T = sec(durMs);
  const args: string[] = [];
  const filters: string[] = [`color=c=${comp.background.replace('#', '0x')}:s=${W}x${H}:r=${fps}:d=${T},format=yuva420p[base0]`];
  let baseLabel = 'base0';
  let n = 0;
  const inWindow = (start: number, end: number) => start < seg.end && end > seg.start;

  // Faixas de vídeo: a primeira faixa fica embaixo. O áudio dos vídeos vai para a mixagem à parte.
  for (const track of comp.tracks.filter((t) => t.kind === 'video')) {
    if (track.muted) continue;
    for (const clip of [...track.clips].sort((a, b) => a.start - b.start)) {
      if (!inWindow(clip.start, clip.start + clip.duration)) continue;
      const m = input.need(clip.assetId);
      // Recorte do clipe dentro do trecho (só difere do clipe inteiro quando não houve ponto de corte limpo).
      const skip = Math.max(0, seg.start - clip.start);
      const relStart = clip.start + skip - seg.start;
      const visible = Math.min(clip.start + clip.duration, seg.end) - (clip.start + skip);
      const dur = sec(visible);
      const frames = Math.max(1, Math.round((clip.duration / 1000) * fps));
      const vl = `v${n}`;
      const chain: string[] = [];
      if (m.kind === 'image') {
        args.push('-i', m.path);
        const { z, x, y } = cameraExpr(clip.cameraFx, frames);
        chain.push(
          `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase`,
          `crop=${W * 2}:${H * 2}`,
          'setsar=1',
          `zoompan=z='${z}':x='${x}':y='${y}':d=${frames}:s=${W}x${H}:fps=${fps}`,
        );
        if (skip > 0) chain.push(`trim=start=${sec(skip)}`, 'setpts=PTS-STARTPTS');
      } else {
        args.push('-ss', sec(clip.inPoint + skip), '-t', dur, '-i', m.path);
        chain.push(`scale=${W}:${H}:force_original_aspect_ratio=increase`, `crop=${W}:${H}`, 'setsar=1', `fps=${fps}`);
      }
      chain.push('format=yuva420p');
      if (clip.fadeInMs > 0 && skip === 0) chain.push(`fade=t=in:st=0:d=${sec(clip.fadeInMs)}:alpha=1`);
      if (clip.fadeOutMs > 0) chain.push(`fade=t=out:st=${sec(Math.max(0, clip.duration - clip.fadeOutMs - skip))}:d=${sec(clip.fadeOutMs)}:alpha=1`);
      chain.push(`trim=duration=${dur}`, `setpts=PTS-STARTPTS+${sec(relStart)}/TB`);
      filters.push(`[${n}:v]${chain.join(',')}[${vl}]`);
      const next = `base${n + 1}`;
      filters.push(`[${baseLabel}][${vl}]overlay=eof_action=pass:enable='between(t,${sec(relStart)},${sec(relStart + visible)})'[${next}]`);
      baseLabel = next;
      n++;
    }
  }

  // Legendas e textos deste trecho, com tempos relativos ao início dele.
  const clipTimes = <T extends { start: number; end: number }>(items: T[]): T[] =>
    items.filter((c) => inWindow(c.start, c.end)).map((c) => ({ ...c, start: Math.max(0, c.start - seg.start), end: Math.min(durMs, c.end - seg.start) }));
  const cues = clipTimes(input.cues);
  const texts = clipTimes(input.textClips);
  const ass = cues.length || texts.length ? buildAss({ width: W, height: H, captionStyle: input.captionStyle, cues, textClips: texts }) : null;
  const assFile = `subs_${input.index}.ass`;
  // Remove o canal alfa antes do acabamento: os filtros trabalham com 3 planos em vez de 4.
  const post = ['format=yuv420p', ...finishFilters(input.style)];
  if (ass) post.push(`subtitles=${assFile}`);
  filters.push(`[${baseLabel}]${post.join(',')}[vout]`);
  const output = `seg_${String(input.index).padStart(4, '0')}.mp4`;
  args.push('-filter_complex', filters.join(';'), '-map', '[vout]', '-an', ...videoCodecArgs(input.encoder, preset.videoBitrate), '-r', String(fps), '-frames:v', String(frames), output);
  return { ...seg, args, ass, assFile, output, frames };
}

function buildAudio(input: {
  comp: Composition;
  need: (id: string | null) => MediaInfo;
  totalMs: number;
  loudnessNormalize: boolean;
  audioBitrate: string;
}): { args: string[]; output: string } {
  const T = sec(input.totalMs);
  const args: string[] = [];
  const filters: string[] = [];
  const labels: string[] = [];
  const add = (clip: Clip, m: MediaInfo) => {
    args.push('-ss', sec(clip.inPoint), '-t', sec(clip.duration), '-i', m.path);
    const al = `a${labels.length}`;
    filters.push(audioChain(`${labels.length}:a`, clip, al));
    labels.push(al);
  };
  for (const track of input.comp.tracks) {
    if (track.muted || (track.kind !== 'video' && track.kind !== 'audio')) continue;
    for (const clip of track.clips) {
      const m = input.need(clip.assetId);
      if (track.kind === 'video' ? m.kind === 'video' && m.hasAudio && clip.volume > 0 : m.hasAudio || m.kind === 'audio') add(clip, m);
    }
  }
  if (labels.length) {
    const tail = ['apad', `atrim=0:${T}`];
    if (input.loudnessNormalize) tail.push('loudnorm=I=-14:TP=-1.5:LRA=11');
    tail.push('aresample=48000');
    filters.push(`${labels.map((l) => `[${l}]`).join('')}amix=inputs=${labels.length}:duration=longest:dropout_transition=0:normalize=0,${tail.join(',')}[aout]`);
  } else {
    filters.push(`anullsrc=r=48000:cl=stereo,atrim=0:${T}[aout]`);
  }
  const output = 'audio.m4a';
  args.push('-filter_complex', filters.join(';'), '-map', '[aout]', '-c:a', 'aac', '-b:a', input.audioBitrate, '-ar', '48000', '-t', T, output);
  return { args, output };
}

function audioChain(src: string, clip: { duration: number; volume: number; fadeInMs: number; fadeOutMs: number; start: number }, label: string): string {
  const parts = [`atrim=0:${sec(clip.duration)}`, 'asetpts=PTS-STARTPTS', `volume=${clip.volume.toFixed(3)}`];
  if (clip.fadeInMs > 0) parts.push(`afade=t=in:st=0:d=${sec(clip.fadeInMs)}`);
  if (clip.fadeOutMs > 0) parts.push(`afade=t=out:st=${sec(Math.max(0, clip.duration - clip.fadeOutMs))}:d=${sec(clip.fadeOutMs)}`);
  parts.push(`adelay=delays=${Math.round(clip.start)}:all=1`, 'aformat=sample_rates=48000:channel_layouts=stereo');
  return `[${src}]${parts.join(',')}[${label}]`;
}

/* --------------------------------- Execução --------------------------------- */

export function startRender(input: { compositionId: string; presetId?: string; loudnessNormalize: boolean; alsoMobileVersion: boolean; makeCover: boolean }) {
  const comp = getComposition(input.compositionId);
  const preset = getPreset(input.presetId ?? comp.presetId);
  return enqueue({
    kind: 'render',
    title: `Renderizar "${comp.title}" (${preset.label})`,
    category: 'render',
    projectId: comp.projectId,
    run: async (ctx) => {
      const media = new Map<string, MediaInfo>();
      for (const t of comp.tracks) {
        for (const c of t.clips) {
          if (!c.assetId || media.has(c.assetId)) continue;
          const a = getAsset(c.assetId);
          const p = assetPath(a);
          if (!existsSync(p)) throw new AppError('NOT_FOUND', `Arquivo ausente no disco: ${a.title}`);
          let hasAudio = a.kind === 'audio';
          if (a.kind === 'video') {
            try {
              hasAudio = (await probe(p)).hasAudio;
            } catch {
              hasAudio = false;
            }
          }
          media.set(a.id, { path: p, kind: a.kind, hasAudio });
        }
      }
      const style = comp.styleId ? safeStyle(comp.styleId) : null;
      const captionStyle = style?.data.textStyle ?? getSettings().editor.defaultTextStyle;
      let cues: Cue[] = [];
      if (comp.subtitleAssetId && style?.data.captionStyle !== 'none') {
        cues = readSubtitleDoc(getAsset(comp.subtitleAssetId)).cues;
      }
      const work = join(getPaths().temp, `render_${ctx.jobId}`);
      mkdirSync(work, { recursive: true });
      const outName = `${newId('r_')}.mp4`;
      const outPath = join(projectMediaDir(comp.projectId), outName);
      let encoder = await chooseEncoder();
      try {
        const planFor = (enc: VideoEncoder) => buildRenderPlan({ composition: comp, preset, media, style, captionStyle, cues, loudnessNormalize: input.loudnessNormalize, output: outPath, encoder: enc });
        let plan = planFor(encoder);
        const notes: string[] = [];
        if (preset.maxDurationSec && plan.totalMs / 1000 > preset.maxDurationSec) {
          notes.push(`A duração (${Math.round(plan.totalMs / 1000)} s) excede o limite usual do formato (${preset.maxDurationSec} s).`);
        }
        log({
          level: 'debug',
          category: 'render',
          action: 'render.plan',
          status: 'info',
          projectId: comp.projectId,
          correlationId: ctx.correlationId,
          message: `Plano de renderização: ${media.size} arquivo(s), ${Math.round(plan.totalMs / 1000)} s em ${plan.segments.length} trecho(s), ${preset.width}×${preset.height}, encoder ${encoderLabel(encoder)}.`,
          details: { inputs: media.size, cues: cues.length, preset: preset.id, encoder: encoder.kind, segments: plan.segments.length },
        });
        ctx.progress(0.01, 'Renderizando');
        const share = input.alsoMobileVersion ? 0.8 : 0.95;
        const t0 = Date.now();
        const render = (p: RenderPlan, enc: VideoEncoder) =>
          executePlan(p, { work, signal: ctx.signal, parallel: segmentParallelism(enc), onProgress: (f) => ctx.progress(f * share, `Renderizando ${Math.round(f * 100)}%`) });
        try {
          await render(plan, encoder);
        } catch (err) {
          // GPU recusou (driver antigo, sessões esgotadas, resolução não suportada): refaz na CPU.
          if (encoder.kind === 'cpu' || (err instanceof AppError && err.code === 'CANCELLED')) throw err;
          notes.push(`${encoderLabel(encoder)} falhou; o vídeo foi codificado pela CPU.`);
          log({ level: 'warn', category: 'render', action: 'render.encoder_fallback', status: 'error', projectId: comp.projectId, correlationId: ctx.correlationId, message: `${encoderLabel(encoder)} falhou; refazendo com libx264.`, details: { error: (err as Error).message } });
          encoder = { kind: 'cpu', preset: getSettings().render?.cpuPreset ?? 'medium' };
          plan = planFor(encoder);
          await render(plan, encoder);
        }
        log({ category: 'render', action: 'render.timing', status: 'ok', projectId: comp.projectId, correlationId: ctx.correlationId, message: `Render de ${Math.round(plan.totalMs / 1000)} s concluído em ${Math.round((Date.now() - t0) / 1000)} s (${encoderLabel(encoder)}).`, details: { videoSec: plan.totalMs / 1000, renderSec: (Date.now() - t0) / 1000, encoder: encoder.kind } });
        const master = await registerAsset({ projectId: comp.projectId, fileName: outName, kind: 'video', origin: 'rendered', title: `${comp.title} — ${preset.label}`, mime: 'video/mp4', correlationId: ctx.correlationId });
        const result: Record<string, unknown> = { assetId: master.id, notes };
        if (input.alsoMobileVersion && preset.id !== 'tiktok_mobile') {
          ctx.progress(0.82, 'Gerando versão para celular');
          const mobName = `${newId('r_')}.mp4`;
          await runFfmpeg(
            ['-i', outPath, ...videoCodecArgs(encoder, '6M'), '-c:a', 'copy', '-movflags', '+faststart', join(projectMediaDir(comp.projectId), mobName)],
            { signal: ctx.signal, totalMs: plan.totalMs, onProgress: (f) => ctx.progress(0.82 + f * 0.13) },
          );
          const mob = await registerAsset({ projectId: comp.projectId, fileName: mobName, kind: 'video', origin: 'rendered', title: `${comp.title} — versão celular`, mime: 'video/mp4', correlationId: ctx.correlationId });
          result.mobileAssetId = mob.id;
        }
        if (input.makeCover) {
          ctx.progress(0.97, 'Gerando capa');
          const coverName = `${newId('c_')}.jpg`;
          try {
            await runFfmpeg(['-ss', '0.3', '-i', outPath, '-frames:v', '1', '-q:v', '2', join(projectMediaDir(comp.projectId), coverName)], { signal: ctx.signal });
            const cover = await registerAsset({ projectId: comp.projectId, fileName: coverName, kind: 'image', origin: 'rendered', title: `${comp.title} — capa`, mime: 'image/jpeg', correlationId: ctx.correlationId });
            result.coverAssetId = cover.id;
          } catch (err) {
            notes.push(`Capa não gerada: ${(err as Error).message}`);
          }
        }
        return result;
      } catch (err) {
        rmSync(outPath, { force: true });
        throw err;
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
    },
  });
}

/**
 * Quantos trechos renderizar ao mesmo tempo. O grafo de filtros (movimento de câmera, acabamento,
 * legendas) usa pouco mais de 1 núcleo por processo; com GPU a codificação sai da CPU, então
 * vale rodar mais trechos juntos. Na CPU o x264 já usa todos os núcleos.
 */
export function segmentParallelism(enc: VideoEncoder, cores = availableParallelism()): number {
  if (enc.kind !== 'cpu') return Math.max(2, Math.min(4, Math.floor(cores / 3)));
  return Math.max(1, Math.min(3, Math.floor(cores / 6)));
}

/** Executa o plano: trechos de vídeo em paralelo (limitado), áudio junto, e a união no fim. */
export async function executePlan(plan: RenderPlan, opts: { work: string; signal?: AbortSignal; parallel: number; onProgress?: (f: number) => void }): Promise<void> {
  const { work } = opts;
  for (const s of plan.segments) if (s.ass) writeFileSync(join(work, s.assFile), s.ass, 'utf8');
  writeFileSync(join(work, plan.mux.listFile), plan.mux.list, 'utf8');
  // Um erro em um trecho cancela os demais.
  const local = new AbortController();
  const onAbort = () => local.abort();
  opts.signal?.addEventListener('abort', onAbort, { once: true });
  const done = new Map<number, number>();
  const report = () => {
    let ms = 0;
    plan.segments.forEach((s, i) => (ms += (done.get(i) ?? 0) * (s.end - s.start)));
    opts.onProgress?.(Math.min(0.98, (ms / plan.totalMs) * 0.97));
  };
  const tasks: Array<() => Promise<void>> = plan.segments.map((s, i) => () =>
    runFfmpeg(s.args, { cwd: work, signal: local.signal, totalMs: s.end - s.start, onProgress: (f) => { done.set(i, f); report(); } }).then(() => {
      done.set(i, 1);
      report();
    }),
  );
  tasks.push(() => runFfmpeg(plan.audio.args, { cwd: work, signal: local.signal }));
  let next = 0;
  let failure: unknown = null;
  const worker = async () => {
    while (next < tasks.length && !failure) {
      const t = tasks[next++]!;
      try {
        await t();
      } catch (err) {
        if (!failure) failure = err;
        local.abort();
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.max(1, Math.min(opts.parallel, tasks.length)) }, worker));
    if (opts.signal?.aborted) throw new AppError('CANCELLED', 'Renderização cancelada.');
    if (failure) throw failure;
    await runFfmpeg(plan.mux.args, { cwd: work, signal: opts.signal });
    opts.onProgress?.(1);
  } finally {
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

function safeStyle(id: string): StylePreset | null {
  try {
    return getStyle(id);
  } catch {
    return null;
  }
}
