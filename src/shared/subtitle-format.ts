/** Formatos de legenda (SRT/VTT) — funções puras compartilhadas entre processo principal e interface. */

export interface Cue {
  start: number; // ms
  end: number; // ms
  text: string;
}

function pad(n: number, l = 2): string {
  return String(Math.floor(n)).padStart(l, '0');
}

export function msToSrtTime(ms: number): string {
  const h = ms / 3600000;
  const m = (ms % 3600000) / 60000;
  const s = (ms % 60000) / 1000;
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
}

export function toSrt(cues: Cue[]): string {
  return cues.map((c, i) => `${i + 1}\n${msToSrtTime(c.start)} --> ${msToSrtTime(c.end)}\n${c.text}\n`).join('\n');
}

export function toVtt(cues: Cue[]): string {
  return 'WEBVTT\n\n' + cues.map((c) => `${msToSrtTime(c.start).replace(',', '.')} --> ${msToSrtTime(c.end).replace(',', '.')}\n${c.text}\n`).join('\n');
}

export function parseSrt(text: string): Cue[] {
  const blocks = text.replace(/\r/g, '').split(/\n\n+/);
  const cues: Cue[] = [];
  const t = (s: string) => {
    const m = s.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    return m ? Number(m[1]) * 3600000 + Number(m[2]) * 60000 + Number(m[3]) * 1000 + Number(m[4]!.padEnd(3, '0').slice(0, 3)) : 0;
  };
  for (const b of blocks) {
    const lines = b.split('\n').filter(Boolean);
    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx < 0) continue;
    const [a, z] = lines[timeIdx]!.split('-->');
    cues.push({ start: t(a!), end: t(z!), text: lines.slice(timeIdx + 1).join('\n') });
  }
  return cues;
}
