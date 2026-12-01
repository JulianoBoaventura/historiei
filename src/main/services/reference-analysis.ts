/**
 * Funções puras da análise de vídeos de referência: leitura da saída do FFmpeg,
 * métricas de ritmo/cor, transcrição VTT e montagem/normalização dos pedidos à IA.
 * Não dependem do Electron nem do banco — são testadas isoladamente.
 */
import type { CameraFx, ReferenceMetrics, ReferenceProfile, StyleCategory, StylePresetData } from '@shared/types';
import { CAMERA_FX, STYLE_CATEGORIES } from '@shared/types';
import { normalizeSkillDrafts, skillsPromptBlock } from './skill-logic';
import type { Skill } from '@shared/types';

/* ------------------------------- Entrada (link) ------------------------------- */

const VIDEO_EXT = /\.(mp4|mov|webm|mkv|m4v)$/i;

export type ReferenceUrlKind = { kind: 'direct' | 'platform'; url: string; platform: string };

/** Valida o link colado pelo usuário e decide como baixar (arquivo direto ou yt-dlp). */
export function classifyReferenceUrl(raw: string): ReferenceUrlKind {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new Error('Link inválido. Cole o endereço completo do vídeo (começando com https://).');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Somente links http(s) são aceitos.');
  const host = u.hostname.replace(/^www\.|^m\./, '').toLowerCase();
  const platform =
    /(^|\.)youtube\.com$|^youtu\.be$/.test(host)
      ? 'YouTube'
      : /(^|\.)tiktok\.com$/.test(host)
        ? 'TikTok'
        : /(^|\.)instagram\.com$/.test(host)
          ? 'Instagram'
          : /(^|\.)(facebook\.com|fb\.watch)$/.test(host)
            ? 'Facebook'
            : /(^|\.)(x\.com|twitter\.com)$/.test(host)
              ? 'X'
              : /(^|\.)vimeo\.com$/.test(host)
                ? 'Vimeo'
                : /(^|\.)kwai\.com$/.test(host)
                  ? 'Kwai'
                  : host;
  return { kind: VIDEO_EXT.test(u.pathname) ? 'direct' : 'platform', url: u.toString(), platform };
}

/* ------------------------------ Saída do FFmpeg ------------------------------ */

/** Instantes (s) dos cortes detectados por select='gt(scene,X)',showinfo. */
export function parseSceneCuts(stderr: string): number[] {
  const out: number[] = [];
  for (const m of stderr.matchAll(/Parsed_showinfo[^\n]*?pts_time:\s*([0-9.]+)/g)) {
    const t = Number(m[1]);
    if (Number.isFinite(t)) out.push(t);
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

/** Trechos de silêncio (s) do filtro silencedetect. */
export function parseSilences(stderr: string, totalSec: number): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = [];
  let open: number | null = null;
  for (const line of stderr.split('\n')) {
    const s = line.match(/silence_start:\s*(-?[0-9.]+)/);
    if (s) open = Math.max(0, Number(s[1]));
    const e = line.match(/silence_end:\s*([0-9.]+)/);
    if (e && open !== null) {
      out.push({ start: open, end: Number(e[1]) });
      open = null;
    }
  }
  if (open !== null && totalSec > open) out.push({ start: open, end: totalSec });
  return out;
}

export function aspectLabel(w: number | null, h: number | null): string {
  if (!w || !h) return 'desconhecido';
  const r = w / h;
  const known: Array<[string, number]> = [
    ['9:16', 9 / 16],
    ['3:4', 3 / 4],
    ['4:5', 4 / 5],
    ['1:1', 1],
    ['4:3', 4 / 3],
    ['16:9', 16 / 9],
    ['21:9', 21 / 9],
  ];
  const best = known.reduce((a, b) => (Math.abs(b[1] - r) < Math.abs(a[1] - r) ? b : a));
  return Math.abs(best[1] - r) / best[1] < 0.06 ? best[0] : `${w}:${h}`;
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
};

/** Métricas de ritmo a partir dos cortes. Cortes a menos de 0,25 s um do outro são unidos (flashes). */
export function computeRhythm(durationMs: number, cutsSec: number[]): Pick<
  ReferenceMetrics,
  'shots' | 'shotCount' | 'avgShotMs' | 'medianShotMs' | 'minShotMs' | 'maxShotMs' | 'cutsPerMinute' | 'hookCuts' | 'firstCutMs' | 'pacingCurve'
> {
  const cuts: number[] = [];
  for (const c of cutsSec.map((s) => Math.round(s * 1000)).filter((ms) => ms > 150 && ms < durationMs - 150)) {
    if (!cuts.length || c - cuts[cuts.length - 1]! >= 250) cuts.push(c);
  }
  const bounds = [0, ...cuts, durationMs];
  const shots = bounds.slice(0, -1).map((start, i) => ({ startMs: start, endMs: bounds[i + 1]! }));
  const lens = shots.map((s) => s.endMs - s.startMs);
  const curve = Array.from({ length: 10 }, () => 0);
  for (const c of cuts) curve[Math.min(9, Math.floor((c / Math.max(1, durationMs)) * 10))]!++;
  return {
    shots,
    shotCount: shots.length,
    avgShotMs: shots.length ? Math.round(durationMs / shots.length) : durationMs,
    medianShotMs: median(lens),
    minShotMs: lens.length ? Math.min(...lens) : 0,
    maxShotMs: lens.length ? Math.max(...lens) : 0,
    cutsPerMinute: durationMs > 0 ? Math.round((cuts.length / (durationMs / 60_000)) * 10) / 10 : 0,
    hookCuts: cuts.filter((c) => c <= 3000).length,
    firstCutMs: cuts[0] ?? null,
    pacingCurve: curve,
  };
}

export function soundRatio(totalSec: number, silences: Array<{ start: number; end: number }>): number {
  if (totalSec <= 0) return 0;
  const silent = silences.reduce((acc, s) => acc + Math.max(0, Math.min(totalSec, s.end) - Math.max(0, s.start)), 0);
  return Math.round(Math.max(0, Math.min(1, 1 - silent / totalSec)) * 100) / 100;
}

/** Até `max` instantes de quadros-chave: o primeiro segundo (gancho) + meio de cada plano. */
export function pickKeyframeTimes(shots: Array<{ startMs: number; endMs: number }>, durationMs: number, max = 12): number[] {
  const mids = shots.map((s) => Math.round((s.startMs + s.endMs) / 2));
  let picked: number[];
  if (mids.length <= max - 1) picked = mids;
  else picked = Array.from({ length: max - 1 }, (_, i) => mids[Math.round((i * (mids.length - 1)) / (max - 2))]!);
  const hook = Math.min(500, Math.max(0, durationMs - 1));
  const all = [hook, ...picked].filter((t) => t >= 0 && t < Math.max(1, durationMs));
  const out: number[] = [];
  for (const t of all.sort((a, b) => a - b)) if (!out.length || t - out[out.length - 1]! >= 300) out.push(t);
  return out.slice(0, max);
}

/* ---------------------------------- Cor ---------------------------------- */

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

/**
 * Estatísticas de cor a partir de quadros brutos RGB24 (frameW×frameH cada):
 * paleta dominante (k-means determinístico), brilho, saturação, contraste,
 * calor (vermelho − azul) e queda de luz nas bordas (vinheta).
 */
export type ColorStats = NonNullable<ReferenceMetrics['color']>;

export function colorStats(raw: Buffer, frameW: number, frameH: number, k = 5): ColorStats | null {
  const px = Math.floor(raw.length / 3);
  if (px === 0) return null;
  const frameSize = frameW * frameH;
  let sumL = 0;
  let sumL2 = 0;
  let sumS = 0;
  let sumRB = 0;
  let edge = 0;
  let edgeN = 0;
  let center = 0;
  let centerN = 0;
  const samples: Array<[number, number, number]> = [];
  for (let i = 0; i < px; i++) {
    const r = raw[i * 3]!;
    const g = raw[i * 3 + 1]!;
    const b = raw[i * 3 + 2]!;
    const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const s = mx === 0 ? 0 : (mx - mn) / mx;
    sumL += l;
    sumL2 += l * l;
    sumS += s;
    sumRB += (r - b) / 255;
    const p = i % frameSize;
    const x = p % frameW;
    const y = Math.floor(p / frameW);
    const nx = Math.abs(x - (frameW - 1) / 2) / (frameW / 2);
    const ny = Math.abs(y - (frameH - 1) / 2) / (frameH / 2);
    if (nx > 0.75 || ny > 0.75) {
      edge += l;
      edgeN++;
    } else if (nx < 0.4 && ny < 0.4) {
      center += l;
      centerN++;
    }
    if (i % 2 === 0) samples.push([r, g, b]);
  }
  const brightness = sumL / px;
  const contrast = Math.sqrt(Math.max(0, sumL2 / px - brightness * brightness));
  const vignette = centerN && edgeN ? Math.max(0, center / centerN - edge / edgeN) : 0;
  return {
    palette: kmeansPalette(samples, k),
    brightness: round2(brightness),
    saturation: round2(sumS / px),
    contrast: round2(contrast),
    warmth: round2(sumRB / px),
    vignette: round2(vignette),
  };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

function kmeansPalette(samples: Array<[number, number, number]>, k: number): string[] {
  if (!samples.length) return [];
  const byLum = [...samples].sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
  let centers = Array.from({ length: Math.min(k, samples.length) }, (_, i) => [...byLum[Math.floor(((i + 0.5) * byLum.length) / k)]!] as [number, number, number]);
  let counts: number[] = [];
  for (let iter = 0; iter < 12; iter++) {
    const sums = centers.map(() => [0, 0, 0]);
    counts = centers.map(() => 0);
    for (const s of samples) {
      let best = 0;
      let bestD = Infinity;
      centers.forEach((c, ci) => {
        const d = (c[0] - s[0]) ** 2 + (c[1] - s[1]) ** 2 + (c[2] - s[2]) ** 2;
        if (d < bestD) {
          bestD = d;
          best = ci;
        }
      });
      sums[best]![0]! += s[0];
      sums[best]![1]! += s[1];
      sums[best]![2]! += s[2];
      counts[best]!++;
    }
    centers = centers.map((c, ci) => (counts[ci] ? [sums[ci]![0]! / counts[ci]!, sums[ci]![1]! / counts[ci]!, sums[ci]![2]! / counts[ci]!] : c)) as typeof centers;
  }
  const out: string[] = [];
  centers
    .map((c, i) => ({ c, n: counts[i] ?? 0 }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .forEach(({ c }) => {
      const h = hex(c[0], c[1], c[2]);
      if (!out.includes(h)) out.push(h);
    });
  return out;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Converte as medidas de cor do vídeo em acabamento do estilo (filtros do render). */
export function finishFromColor(c: ColorStats | null): StylePresetData['finish'] {
  if (!c) return { grain: 0, vignette: 0, saturation: 1, contrast: 1, warmth: 0 };
  return {
    grain: 0,
    vignette: round2(clamp(c.vignette * 3, 0, 0.6)),
    saturation: c.saturation < 0.06 ? 0 : round2(clamp(1 + (c.saturation - 0.35) * 1.2, 0.5, 1.35)),
    contrast: round2(clamp(1 + (c.contrast - 0.22) * 1.5, 0.85, 1.3)),
    warmth: round2(clamp(c.warmth * 2.5, -0.6, 0.6)),
  };
}

/* ------------------------------- Transcrição ------------------------------- */

export interface TimedText {
  start: number;
  end: number;
  text: string;
}

const tsToMs = (t: string) => {
  const p = t.trim().replace(',', '.').split(':').map(Number);
  const [h, m, s] = p.length === 3 ? p : [0, p[0] ?? 0, p[1] ?? 0];
  return Math.round(((h ?? 0) * 3600 + (m ?? 0) * 60 + (s ?? 0)) * 1000);
};

/** Lê WebVTT/SRT (inclusive legendas automáticas com linhas repetidas) em trechos sem duplicação. */
export function parseVtt(text: string): TimedText[] {
  const out: TimedText[] = [];
  let lastLine = '';
  for (const block of text.replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = block.split('\n');
    const ti = lines.findIndex((l) => l.includes('-->'));
    if (ti < 0) continue;
    const [a, b] = lines[ti]!.split('-->');
    const start = tsToMs(a!);
    const end = tsToMs(b!.trim().split(/\s+/)[0]!);
    const newLines: string[] = [];
    for (const raw of lines.slice(ti + 1)) {
      const l = raw.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
      if (!l || l === lastLine) continue;
      newLines.push(l);
      lastLine = l;
    }
    if (newLines.length) out.push({ start, end, text: newLines.join(' ') });
  }
  return out;
}

export function speechStats(parts: TimedText[], durationMs: number): ReferenceMetrics['speech'] {
  const text = parts.map((p) => p.text).join(' ').trim();
  if (!text) return null;
  const words = text.split(/\s+/).length;
  const hookText = parts
    .filter((p) => p.start < 3000)
    .map((p) => p.text)
    .join(' ')
    .slice(0, 300);
  return { words, wordsPerMinute: durationMs > 0 ? Math.round(words / (durationMs / 60_000)) : 0, hookText };
}

/* ------------------------------ Pedidos à IA ------------------------------ */

export function metricsSummary(m: ReferenceMetrics): string {
  const s = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  return [
    `Duração: ${s(m.durationMs)} · formato ${m.aspectRatio}${m.width ? ` (${m.width}×${m.height})` : ''}`,
    `Planos (cortes detectados): ${m.shotCount} · duração média ${s(m.avgShotMs)} · mediana ${s(m.medianShotMs)} · mín ${s(m.minShotMs)} · máx ${s(m.maxShotMs)}`,
    `Cortes por minuto: ${m.cutsPerMinute} · cortes nos 3 primeiros segundos: ${m.hookCuts}${m.firstCutMs !== null ? ` · primeiro corte em ${s(m.firstCutMs)}` : ''}`,
    `Curva de ritmo (cortes por décimo do vídeo): ${m.pacingCurve.join(', ')}`,
    m.soundRatio !== null ? `Áudio presente em ${Math.round(m.soundRatio * 100)}% do tempo` : 'Sem trilha de áudio',
    m.color &&
      `Cor: paleta ${m.color.palette.join(', ')} · brilho ${m.color.brightness} · saturação ${m.color.saturation} · contraste ${m.color.contrast} · calor ${m.color.warmth}`,
    m.speech && `Fala: ${m.speech.words} palavras · ${m.speech.wordsPerMinute} palavras/min · gancho falado: "${m.speech.hookText}"`,
    `Planos: ${m.shots
      .slice(0, 80)
      .map((x) => `${(x.startMs / 1000).toFixed(1)}–${(x.endMs / 1000).toFixed(1)}`)
      .join(' | ')}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export const ANALYSIS_SYSTEM = [
  'Você é um diretor de criação e analista de vídeos curtos do HISTORIEI.',
  'Você recebe quadros-chave, métricas medidas e (quando houver) a transcrição de um vídeo de REFERÊNCIA.',
  'Seu trabalho é extrair a FÓRMULA do vídeo (estética, ritmo, estrutura, gancho, narração e técnicas de retenção) para que o usuário crie uma história NOVA e ORIGINAL com a mesma base técnica.',
  'Descreva técnicas e estética de forma genérica e reutilizável; nunca reproduza falas, nomes, marcas, personagens ou enredo do original como algo a ser copiado — liste-os em "doNotCopy".',
  'Use os números medidos (duração, cortes, palavras por minuto) em vez de estimativas.',
  'Responda em português do Brasil, exceto promptSuffix e negativePrompt, que devem ser em inglês.',
].join('\n');

export function buildAnalysisPrompt(input: {
  title: string;
  meta: { platform?: string; description?: string } | null;
  metrics: ReferenceMetrics;
  transcript: string;
  frameCount: number;
  /** Skills já na biblioteca ("categoria: nome"), para a IA reaproveitar o nome quando for a mesma técnica. */
  knownSkills?: string[];
}): string {
  return [
    `# Vídeo de referência: ${input.title}${input.meta?.platform ? ` (${input.meta.platform})` : ''}`,
    input.meta?.description && `Descrição publicada (contexto, não copiar):\n${input.meta.description.slice(0, 1500)}`,
    `# Métricas medidas com FFmpeg\n${metricsSummary(input.metrics)}`,
    `# Quadros-chave\n${input.frameCount} imagens em ordem cronológica, nos instantes (ms): ${input.metrics.keyframeTimesMs.join(', ')}. A primeira é o gancho.`,
    `# Skills
Liste de 3 a 6 skills por categoria — técnicas REUTILIZÁVEIS em outros vídeos, nunca o conteúdo deste:
- audio: voz e entonação, ritmo de fala, trilha, efeitos sonoros, pausas, mixagem;
- animacao: movimento de câmera, tipo de animação, transições, ritmo de cortes, timing do gancho;
- design: paleta, tipografia, legendas na tela, composição, elementos gráficos.
${input.knownSkills?.length ? `Já existem na biblioteca (se for a MESMA técnica, repita exatamente o nome): ${input.knownSkills.slice(0, 150).join('; ')}` : ''}`,
    input.transcript ? `# Transcrição\n${input.transcript.slice(0, 15_000)}` : '# Transcrição\nNão disponível — deduza a narração apenas pelos quadros e pelo áudio medido.',
    `# Tarefa
Responda SOMENTE com um objeto JSON válido, sem texto antes ou depois, neste formato:
{
  "summary": "2–3 frases sobre o que é o vídeo e por que ele funciona",
  "format": {"genre": "", "tone": "", "audience": "", "narrativeMode": "ex.: narração em off, diálogo, sem fala, texto na tela", "language": ""},
  "visual": {
    "medium": "uma destas: ${STYLE_CATEGORIES.join(', ')}",
    "description": "estética: técnica (foto real, animação 2D, 3D, anime...), traço, texturas",
    "promptSuffix": "sufixo de prompt de imagem em inglês que reproduz a ESTÉTICA (não o conteúdo)",
    "negativePrompt": "em inglês",
    "palette": "", "lighting": "", "camera": "enquadramentos e movimentos", "composition": "",
    "onScreenText": "como aparecem legendas/títulos na tela",
    "captionStyle": "word_by_word | sentence | none",
    "cameraFx": "um destes: ${CAMERA_FX.join(', ')}"
  },
  "structure": {
    "hook": {"description": "o que acontece no gancho", "technique": "técnica de gancho genérica", "durationSec": 0},
    "beats": [{"name": "", "startSec": 0, "endSec": 0, "purpose": "função narrativa"}],
    "ending": {"description": "", "loopsToStart": false}
  },
  "pacing": "como o ritmo evolui (use a curva de cortes)",
  "audio": {"voice": "tipo de voz e entonação", "music": "", "sfx": ""},
  "retentionTechniques": ["técnicas concretas de retenção"],
  "skills": [{"category": "audio | animacao | design", "name": "nome curto da técnica", "description": "o que é", "instructions": "como aplicar em outro vídeo, passo a passo curto", "promptHint": "trecho de prompt de imagem em inglês (só animação/design, opcional)", "tags": ["..."]}],
  "doNotCopy": ["elementos próprios do original que não devem ser reutilizados"]
}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Extrai o primeiro objeto JSON de uma resposta (tolerante a cercas ```json). */
export function extractJsonObject(text: string): Record<string, unknown> | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1]! : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const v = JSON.parse(candidate.slice(start, end + 1));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const str = (v: unknown, max = 4000) => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) ? Number(v) : 0);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const strList = (v: unknown) => (Array.isArray(v) ? v.map((x) => str(x, 500)).filter(Boolean).slice(0, 30) : []);

export function isCameraFx(v: string): v is CameraFx {
  return (CAMERA_FX as readonly string[]).includes(v);
}

/** Normaliza a resposta da IA num perfil completo e seguro (campos faltantes viram vazio). */
export function normalizeProfile(raw: Record<string, unknown>): ReferenceProfile {
  const format = obj(raw.format);
  const visual = obj(raw.visual);
  const structure = obj(raw.structure);
  const hook = obj(structure.hook);
  const ending = obj(structure.ending);
  const audio = obj(raw.audio);
  const caption = str(visual.captionStyle);
  const fx = str(visual.cameraFx);
  return {
    summary: str(raw.summary),
    format: { genre: str(format.genre, 300), tone: str(format.tone, 300), audience: str(format.audience, 300), narrativeMode: str(format.narrativeMode, 300), language: str(format.language, 60) },
    visual: {
      medium: str(visual.medium, 60),
      description: str(visual.description),
      promptSuffix: str(visual.promptSuffix, 1500),
      negativePrompt: str(visual.negativePrompt, 1500),
      palette: str(visual.palette, 500),
      lighting: str(visual.lighting, 500),
      camera: str(visual.camera, 1000),
      composition: str(visual.composition, 1000),
      onScreenText: str(visual.onScreenText, 1000),
      captionStyle: caption === 'sentence' || caption === 'none' ? caption : 'word_by_word',
      cameraFx: isCameraFx(fx) ? fx : 'zoom_in',
    },
    structure: {
      hook: { description: str(hook.description, 1000), technique: str(hook.technique, 500), durationSec: Math.max(0, num(hook.durationSec)) },
      beats: (Array.isArray(structure.beats) ? structure.beats : [])
        .map(obj)
        .map((b) => ({ name: str(b.name, 200), startSec: Math.max(0, num(b.startSec)), endSec: Math.max(0, num(b.endSec)), purpose: str(b.purpose, 1000) }))
        .filter((b) => b.name || b.purpose)
        .slice(0, 40),
      ending: { description: str(ending.description, 1000), loopsToStart: ending.loopsToStart === true },
    },
    pacing: str(raw.pacing, 2000),
    audio: { voice: str(audio.voice, 500), music: str(audio.music, 500), sfx: str(audio.sfx, 500) },
    retentionTechniques: strList(raw.retentionTechniques),
    doNotCopy: strList(raw.doNotCopy),
    skills: normalizeSkillDrafts(raw.skills),
  };
}

export function styleCategoryFor(medium: string): StyleCategory {
  const m = medium.toLowerCase();
  if ((STYLE_CATEGORIES as readonly string[]).includes(m)) return m as StyleCategory;
  if (/3d|cgi|pixar/.test(m)) return '3d';
  if (/anime|mang/.test(m)) return 'anime';
  if (/cartoon|desenho|2d/.test(m)) return 'cartoon';
  if (/real|foto|photo|document/.test(m)) return 'realista';
  if (/pint|paint|aquarel/.test(m)) return 'pintura';
  if (/ilustr|illustr|quadrinho|comic/.test(m)) return 'ilustracao';
  if (/retr|pixel|noir|vhs/.test(m)) return 'retro';
  return 'custom';
}

/**
 * Durações-alvo das cenas da nova história, seguindo os planos do original.
 * Divide planos longos (máx. 6 s por cena) e une os vizinhos mais curtos até caber no limite.
 */
export function sceneTargets(shots: Array<{ startMs: number; endMs: number }>, maxScenes = 40, minSceneMs = 1200, maxSceneMs = 6000): number[] {
  // Vídeos de motion contínuo têm poucos cortes (planos de 20 s ou mais): divide planos longos,
  // porque cada cena do HISTORIEI vira uma imagem e uma imagem parada por 20 s não segura o ritmo.
  let lens = shots
    .map((s) => Math.max(0, s.endMs - s.startMs))
    .filter((l) => l > 0)
    .flatMap((l) => {
      const parts = Math.max(1, Math.ceil(l / maxSceneMs));
      const base = Math.floor(l / parts);
      return Array.from({ length: parts }, (_, i) => (i === parts - 1 ? l - base * (parts - 1) : base));
    });
  const merge = () => {
    let best = 0;
    let bestSum = Infinity;
    for (let i = 0; i < lens.length - 1; i++) {
      const sum = lens[i]! + lens[i + 1]!;
      if (sum < bestSum) {
        bestSum = sum;
        best = i;
      }
    }
    lens = [...lens.slice(0, best), bestSum, ...lens.slice(best + 2)];
  };
  while (lens.length > maxScenes) merge();
  while (lens.length > 1 && Math.min(...lens) < minSceneMs) merge();
  return lens;
}

export const STORY_SYSTEM = [
  'Você é um roteirista do HISTORIEI que cria histórias ORIGINAIS para vídeos curtos.',
  'Você pode receber a "fórmula" de um vídeo de referência (estética, ritmo, estrutura, gancho, narração), skills da biblioteca do usuário e uma premissa.',
  'Regras obrigatórias:',
  '- A história deve ser NOVA: enredo, personagens, nomes, cenários e falas diferentes de qualquer referência. Não reutilize frases da transcrição nem itens da lista "não copiar".',
  '- Quando houver referência, mantenha a BASE técnica: mesma duração total, mesmo número de cenas com as durações indicadas, mesma técnica de gancho, mesma estrutura de beats, mesma densidade de narração e o mesmo tipo de final.',
  '- Aplique as skills selecionadas de forma concreta (roteiro, narração, prompts de imagem e movimentos de câmera).',
  '- Fatos reais citados devem ser verdadeiros; quando inventar algo numa história de ficção, deixe claro que é ficção.',
  'Responda em português do Brasil, exceto imagePrompt (em inglês).',
].join('\n');

export function buildStoryPrompt(input: {
  profile?: ReferenceProfile | null;
  metrics?: ReferenceMetrics | null;
  premise: string;
  title?: string;
  targetsMs: number[];
  skills?: Array<Pick<Skill, 'category' | 'name' | 'description' | 'instructions' | 'promptHint'>>;
}): string {
  const p = input.profile ?? null;
  const m = input.metrics ?? null;
  const wpm = m?.speech?.wordsPerMinute ?? 0;
  const targetWords = m && wpm ? Math.round((wpm * m.durationMs) / 60_000) : 0;
  const skills = skillsPromptBlock(input.skills ?? []);
  return [
    `# Premissa do usuário\n${input.premise.trim() || 'Escolha um tema original adequado ao gênero e ao público da referência.'}`,
    input.title && `Título desejado: ${input.title}`,
    p &&
      `# Fórmula da referência
Resumo: ${p.summary}
Gênero/tom/público: ${p.format.genre} · ${p.format.tone} · ${p.format.audience}
Modo narrativo: ${p.format.narrativeMode}
Gancho (${p.structure.hook.durationSec || 3} s): técnica "${p.structure.hook.technique}" — ${p.structure.hook.description}
Beats:
${p.structure.beats.map((b, i) => `${i + 1}. ${b.name} (${b.startSec}–${b.endSec} s): ${b.purpose}`).join('\n') || '(não informado)'}
Final: ${p.structure.ending.description}${p.structure.ending.loopsToStart ? ' — fecha em loop com o começo' : ''}
Ritmo: ${p.pacing}
Voz/música/efeitos: ${p.audio.voice} · ${p.audio.music} · ${p.audio.sfx}
Técnicas de retenção: ${p.retentionTechniques.join('; ')}
Estética (para os prompts de imagem): ${p.visual.description} · câmera: ${p.visual.camera}
NÃO COPIAR: ${p.doNotCopy.join('; ') || '(nada listado — ainda assim, não copie o enredo)'}`,
    skills && `# Skills da biblioteca a aplicar\n${skills}`,
    m && input.targetsMs.length
      ? `# Métricas a manter
Duração total: ${Math.round(m.durationMs / 1000)} s
Cenas: exatamente ${input.targetsMs.length}, com durações (s): ${input.targetsMs.map((t) => (t / 1000).toFixed(1)).join(', ')}
${targetWords ? `Narração: cerca de ${targetWords} palavras no total (${wpm} palavras/min).` : 'Narração: ajuste ao modo narrativo da referência.'}`
      : '# Duração\nVídeo curto vertical de 30 a 60 s, com 6 a 12 cenas de 2 a 6 s cada (informe durationSec de cada cena).',
    `# Formato da resposta
Responda SOMENTE com um objeto JSON válido:
{"title": "", "logline": "", "synopsis": "", "genre": "", "tone": "", "audience": "", "themes": "",
 "structure": "beats da nova história com tempos",
 "script": "roteiro completo pronto para narração, frases curtas em linhas separadas",
 "scenes": [{"title": "", "summary": "", "narration": "trecho exato da narração", "visualDescription": "", "imagePrompt": "em inglês: cena primeiro, sem descrever o estilo", "cameraFx": "${CAMERA_FX.join('|')}", "durationSec": 0}]}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export interface GeneratedStory {
  title: string;
  logline: string;
  synopsis: string;
  genre: string;
  tone: string;
  audience: string;
  themes: string;
  structure: string;
  script: string;
  scenes: Array<{ title: string; summary: string; narration: string; visualDescription: string; imagePrompt: string; cameraFx: CameraFx; durationMs: number }>;
}

/** Normaliza a história gerada; se a IA errar as durações, usa as durações-alvo da referência. */
export function normalizeGeneratedStory(raw: Record<string, unknown>, targetsMs: number[], fallbackFx: CameraFx): GeneratedStory {
  const scenes = (Array.isArray(raw.scenes) ? raw.scenes : []).map(obj).slice(0, 300);
  return {
    title: str(raw.title, 300) || 'História a partir de referência',
    logline: str(raw.logline, 2000),
    synopsis: str(raw.synopsis, 50_000),
    genre: str(raw.genre, 500),
    tone: str(raw.tone, 500),
    audience: str(raw.audience, 500),
    themes: str(raw.themes, 5000),
    structure: str(raw.structure, 200_000),
    script: str(raw.script, 2_000_000),
    scenes: scenes.map((s, i) => {
      const fx = str(s.cameraFx);
      const sec = num(s.durationSec);
      const target = targetsMs[i];
      return {
        title: str(s.title, 300) || `Cena ${i + 1}`,
        summary: str(s.summary, 20_000),
        narration: str(s.narration, 100_000),
        visualDescription: str(s.visualDescription, 20_000),
        imagePrompt: str(s.imagePrompt, 32_000),
        cameraFx: isCameraFx(fx) ? fx : fallbackFx,
        durationMs: target ?? (sec > 0 ? Math.round(Math.min(sec, 600) * 1000) : 3000),
      };
    }),
  };
}
