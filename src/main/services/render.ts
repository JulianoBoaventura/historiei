import { mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Asset, Composition, RenderPreset, StylePreset, TextStyle, CameraFx } from '@shared/types';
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
import { probe, runFfmpeg } from './ffmpeg';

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
    const w = (f.warmth * 0.15).toFixed(3);
    const nw = (-f.warmth * 0.15).toFixed(3);
    out.push(`colorbalance=rm=${w}:bm=${nw}`);
  }
  if (f.vignette > 0) out.push(`vignette=angle=${(0.15 + 0.6 * f.vignette).toFixed(3)}`);
  if (f.grain > 0) out.push(`noise=alls=${Math.round(f.grain * 30)}:allf=t`);
  return out;
}

export interface RenderPlan {
  args: string[];
  ass: string | null;
  totalMs: number;
}

export function buildRenderPlan(input: {
  composition: Composition;
  preset: RenderPreset;
  media: Map<string, MediaInfo>;
  style: StylePreset | null;
  captionStyle: TextStyle;
  cues: Cue[];
  loudnessNormalize: boolean;
  output: string;
}): RenderPlan {
  const { composition: comp, preset, media } = input;
  const W = preset.width;
  const H = preset.height;
  const fps = preset.fps;
  const totalMs = compositionDuration(comp);
  if (totalMs <= 0) throw new AppError('VALIDATION', 'A timeline está vazia. Adicione clipes antes de renderizar.');
  const T = sec(totalMs);
  const args: string[] = [];
  const filters: string[] = [];
  let inputIdx = 0;
  filters.push(`color=c=${comp.background.replace('#', '0x')}:s=${W}x${H}:r=${fps}:d=${T},format=yuva420p[base0]`);
  let baseLabel = 'base0';
  let overlayN = 0;
  const audioLabels: string[] = [];

  const need = (id: string | null) => {
    if (!id) throw new AppError('VALIDATION', 'Clipe sem arquivo de mídia.');
    const m = media.get(id);
    if (!m) throw new AppError('NOT_FOUND', 'Um arquivo usado na timeline não foi encontrado.', { details: { assetId: id } });
    return m;
  };

  // Faixas de vídeo: a primeira faixa fica embaixo.
  for (const track of comp.tracks.filter((t) => t.kind === 'video')) {
    if (track.muted) continue;
    for (const clip of [...track.clips].sort((a, b) => a.start - b.start)) {
      const m = need(clip.assetId);
      const dur = sec(clip.duration);
      const frames = Math.max(1, Math.round((clip.duration / 1000) * fps));
      const vl = `v${overlayN}`;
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
      } else {
        args.push('-ss', sec(clip.inPoint), '-t', dur, '-i', m.path);
        chain.push(`scale=${W}:${H}:force_original_aspect_ratio=increase`, `crop=${W}:${H}`, 'setsar=1', `fps=${fps}`);
        if (m.hasAudio && clip.volume > 0) {
          const al = `a${audioLabels.length}`;
          filters.push(audioChain(`${inputIdx}:a`, clip, al));
          audioLabels.push(al);
        }
      }
      chain.push('format=yuva420p');
      if (clip.fadeInMs > 0) chain.push(`fade=t=in:st=0:d=${sec(clip.fadeInMs)}:alpha=1`);
      if (clip.fadeOutMs > 0) chain.push(`fade=t=out:st=${sec(Math.max(0, clip.duration - clip.fadeOutMs))}:d=${sec(clip.fadeOutMs)}:alpha=1`);
      chain.push(`trim=duration=${dur}`, `setpts=PTS-STARTPTS+${sec(clip.start)}/TB`);
      filters.push(`[${inputIdx}:v]${chain.join(',')}[${vl}]`);
      const next = `base${overlayN + 1}`;
      filters.push(`[${baseLabel}][${vl}]overlay=eof_action=pass:enable='between(t,${sec(clip.start)},${sec(clip.start + clip.duration)})'[${next}]`);
      baseLabel = next;
      overlayN++;
      inputIdx++;
    }
  }

  // Faixas de áudio
  for (const track of comp.tracks.filter((t) => t.kind === 'audio')) {
    if (track.muted) continue;
    for (const clip of track.clips) {
      const m = need(clip.assetId);
      if (!m.hasAudio && m.kind !== 'audio') continue;
      args.push('-ss', sec(clip.inPoint), '-t', sec(clip.duration), '-i', m.path);
      const al = `a${audioLabels.length}`;
      filters.push(audioChain(`${inputIdx}:a`, clip, al));
      audioLabels.push(al);
      inputIdx++;
    }
  }

  // Acabamento visual + legendas/textos
  const textClips = comp.tracks
    .filter((t) => t.kind === 'text' && !t.muted)
    .flatMap((t) => t.clips)
    .filter((c) => c.text)
    .map((c) => ({ start: c.start, end: c.start + c.duration, text: c.text!, style: c.textStyle ?? input.captionStyle }));
  const ass = input.cues.length || textClips.length ? buildAss({ width: W, height: H, captionStyle: input.captionStyle, cues: input.cues, textClips }) : null;
  const post = [...finishFilters(input.style)];
  if (ass) post.push('subtitles=subs.ass');
  post.push('format=yuv420p');
  filters.push(`[${baseLabel}]${post.join(',')}[vout]`);

  // Mixagem
  if (audioLabels.length) {
    const mix = audioLabels.map((l) => `[${l}]`).join('');
    const tail = [`apad`, `atrim=0:${T}`];
    if (input.loudnessNormalize) tail.push('loudnorm=I=-14:TP=-1.5:LRA=11');
    tail.push('aresample=48000');
    filters.push(`${mix}amix=inputs=${audioLabels.length}:duration=longest:dropout_transition=0:normalize=0,${tail.join(',')}[aout]`);
  } else {
    filters.push(`anullsrc=r=48000:cl=stereo,atrim=0:${T}[aout]`);
  }

  const vb = preset.videoBitrate;
  const bufsize = `${parseInt(vb, 10) * 2}M`;
  args.push(
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[vout]',
    '-map',
    '[aout]',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-profile:v',
    'high',
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(fps),
    '-b:v',
    vb,
    '-maxrate',
    vb,
    '-bufsize',
    bufsize,
    '-c:a',
    'aac',
    '-b:a',
    preset.audioBitrate,
    '-ar',
    '48000',
    '-movflags',
    '+faststart',
    '-t',
    T,
    input.output,
  );
  return { args, ass, totalMs };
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
      try {
        const plan = buildRenderPlan({ composition: comp, preset, media, style, captionStyle, cues, loudnessNormalize: input.loudnessNormalize, output: outPath });
        if (plan.ass) writeFileSync(join(work, 'subs.ass'), plan.ass, 'utf8');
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
          message: `Plano de renderização: ${media.size} arquivo(s), ${Math.round(plan.totalMs / 1000)} s, ${preset.width}×${preset.height}.`,
          details: { inputs: media.size, cues: cues.length, preset: preset.id },
        });
        ctx.progress(0.01, 'Renderizando');
        const share = input.alsoMobileVersion ? 0.8 : 0.95;
        await runFfmpeg(plan.args, { cwd: work, signal: ctx.signal, totalMs: plan.totalMs, onProgress: (f) => ctx.progress(f * share, `Renderizando ${Math.round(f * 100)}%`) });
        const master = await registerAsset({ projectId: comp.projectId, fileName: outName, kind: 'video', origin: 'rendered', title: `${comp.title} — ${preset.label}`, mime: 'video/mp4', correlationId: ctx.correlationId });
        const result: Record<string, unknown> = { assetId: master.id, notes };
        if (input.alsoMobileVersion && preset.id !== 'tiktok_mobile') {
          ctx.progress(0.82, 'Gerando versão para celular');
          const mobName = `${newId('r_')}.mp4`;
          await runFfmpeg(
            ['-i', outPath, '-c:v', 'libx264', '-preset', 'medium', '-b:v', '6M', '-maxrate', '6M', '-bufsize', '12M', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', join(projectMediaDir(comp.projectId), mobName)],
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

function safeStyle(id: string): StylePreset | null {
  try {
    return getStyle(id);
  } catch {
    return null;
  }
}
