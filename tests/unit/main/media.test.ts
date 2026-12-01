import { buildAss, cameraExpr, finishFilters, highlightAss, hexToAss, videoCodecArgs } from '../../../src/main/services/render';
import { wordsToCues } from '../../../src/main/services/subtitles';
import { mapZernioStatus, buildCaption } from '../../../src/main/services/publishing';
import { charsToWords } from '../../../src/main/providers/audio';
import { BUILTIN_STYLES } from '../../../src/main/services/styles';
import type { StylePreset, TextStyle } from '@shared/types';

const style: TextStyle = { fontFamily: 'Inter', fontSize: 64, color: '#FFFFFF', outlineColor: '#000000', outlineWidth: 4, shadow: true, align: 'center', position: 'bottom', highlightColor: '#FFD400' };

describe('render', () => {
  it('converte cores para o formato ASS (BGR)', () => {
    expect(hexToAss('#FF0000')).toBe('&H000000FF');
    expect(hexToAss('#00FF00')).toBe('&H0000FF00');
  });
  it('destaca números e *palavras* na legenda', () => {
    const out = highlightAss('Em *1947* tudo mudou em 3 dias', style);
    expect(out).toContain('1947');
    expect(out).not.toContain('*');
    expect(out.match(/\\c&H/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });
  it('gera ASS com cabeçalho e eventos', () => {
    const ass = buildAss({ width: 1080, height: 1920, captionStyle: style, cues: [{ start: 0, end: 1500, text: 'Olá {mundo}' }], textClips: [] });
    expect(ass).toContain('[Script Info]');
    expect(ass).toContain('PlayResX: 1080');
    expect(ass).toContain('Dialogue:');
    expect(ass).not.toContain('{mundo}');
  });
  it('expressões de câmera cobrem todos os efeitos', () => {
    for (const fx of ['zoom_in', 'zoom_out', 'pan_left', 'pan_right', 'pan_up', 'pan_down', 'shake', 'none'] as const) {
      const e = cameraExpr(fx, 120);
      expect(e.z).toBeTruthy();
    }
    expect(cameraExpr('zoom_in', 100).z).toContain('on/100');
  });
  it('acabamento do estilo vira filtros FFmpeg', () => {
    const doc = { ...BUILTIN_STYLES[0]!, builtin: true, createdAt: '', updatedAt: '', data: { ...(BUILTIN_STYLES[0]!.data as StylePreset['data']) } } as StylePreset;
    const f = finishFilters(doc).join(',');
    expect(f).toMatch(/eq=|noise=|vignette=/);
    expect(finishFilters(null)).toEqual([]);
  });
  it('calor do estilo usa tabela YUV (rápida), não colorbalance', () => {
    const doc = { ...BUILTIN_STYLES[0]!, builtin: true, createdAt: '', updatedAt: '', data: { ...(BUILTIN_STYLES[0]!.data as StylePreset['data']) } } as StylePreset;
    doc.data = { ...doc.data, finish: { ...doc.data.finish, warmth: 0.5 } };
    const f = finishFilters(doc).join(',');
    expect(f).toContain('lutyuv=');
    expect(f).not.toContain('colorbalance');
  });
  it('argumentos do encoder: CPU e GPUs mantêm a mesma taxa', () => {
    const cpu = videoCodecArgs({ kind: 'cpu', preset: 'veryfast' }, '12M');
    expect(cpu).toEqual(expect.arrayContaining(['libx264', 'veryfast', '12M', '24M']));
    expect(videoCodecArgs({ kind: 'nvenc' }, '12M')).toEqual(expect.arrayContaining(['h264_nvenc', '12M']));
    expect(videoCodecArgs({ kind: 'qsv' }, '6M')).toEqual(expect.arrayContaining(['h264_qsv', 'nv12', '12M']));
    expect(videoCodecArgs({ kind: 'amf' }, '6M')).toContain('h264_amf');
    // preset desconhecido volta para o padrão
    expect(videoCodecArgs({ kind: 'cpu', preset: 'ultra' as never }, '6M')).toContain('medium');
  });
});

describe('legendas e narração', () => {
  it('agrupa palavras em blocos curtos', () => {
    const words = 'Em 1947 um trem inteiro sumiu sem deixar rastro'.split(' ').map((w, i) => ({ text: w, start: i * 300, end: i * 300 + 250 }));
    const cues = wordsToCues(words);
    expect(cues.length).toBeGreaterThan(2);
    for (const c of cues) {
      expect(c.text.split(' ').length).toBeLessThanOrEqual(3);
      expect(c.end).toBeGreaterThan(c.start);
    }
  });
  it('converte alinhamento por caractere (ElevenLabs) em palavras', () => {
    const text = 'Oi mundo';
    const chars = [...text];
    const starts = chars.map((_, i) => i * 0.1);
    const ends = chars.map((_, i) => i * 0.1 + 0.09);
    const words = charsToWords(chars, starts, ends);
    expect(words.map((w) => w.text)).toEqual(['Oi', 'mundo']);
    expect(words[1]!.start).toBeGreaterThan(words[0]!.end - 1);
  });
});

describe('publicação', () => {
  it('mapeia status da Zernio', () => {
    expect(mapZernioStatus('publishing')).toBe('processing');
    expect(mapZernioStatus('pending_approval')).toBe('scheduled');
    expect(mapZernioStatus('partial')).toBe('partial');
    expect(mapZernioStatus('???')).toBe('unknown');
  });
  it('monta a legenda com hashtags normalizadas', () => {
    expect(buildCaption(' Texto ', ['historia', '#curiosidades'])).toBe('Texto\n\n#historia #curiosidades');
  });
});
