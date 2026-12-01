import { ipcContract } from '@shared/ipc';
import { parseSrt, toSrt, toVtt, msToSrtTime } from '@shared/subtitle-format';
import { extractJsonArray, parseHashtags, readingStats } from '@shared/text';
import { PROVIDERS } from '@shared/providers';

describe('contrato IPC', () => {
  it('exige confirmação literal para ações irreversíveis', () => {
    expect(ipcContract['publications.submit'].safeParse({ id: 'pub_1', confirm: false }).success).toBe(false);
    expect(ipcContract['publications.submit'].safeParse({ id: 'pub_1', confirm: true }).success).toBe(true);
    expect(ipcContract['backup.restore'].safeParse({ file: 'x', confirm: 'yes' }).success).toBe(false);
    expect(ipcContract['versions.restore'].safeParse({ id: 'v' }).success).toBe(false);
  });
  it('atualização parcial de projeto não reinicia campos com padrões', () => {
    const r = ipcContract['projects.update'].parse({ id: 'p', patch: { name: 'Novo' } });
    expect(r.patch).toEqual({ name: 'Novo' });
  });
  it('recusa payloads inválidos e grandes demais', () => {
    expect(ipcContract['projects.create'].safeParse({ name: '' }).success).toBe(false);
    expect(ipcContract['images.generate'].safeParse({ projectId: 'p', providerId: 'openai', model: 'm', prompt: 'x', n: 9 }).success).toBe(false);
    expect(ipcContract['app.openExternal'].safeParse({ url: 'not a url' }).success).toBe(false);
  });
  it('custo exige confirmação por padrão (confirmCost=false)', () => {
    const r = ipcContract['tts.generate'].parse({ projectId: 'p', providerId: 'elevenlabs', model: 'm', voice: 'v', text: 'oi' });
    expect(r.confirmCost).toBe(false);
  });
});

describe('legendas SRT/VTT', () => {
  it('formata e lê de volta', () => {
    const cues = [
      { start: 0, end: 1234, text: 'Olá' },
      { start: 3_600_000 + 61_005, end: 3_600_000 + 62_000, text: 'Linha 1\nLinha 2' },
    ];
    expect(msToSrtTime(3_661_005)).toBe('01:01:01,005');
    expect(parseSrt(toSrt(cues))).toEqual(cues);
    expect(toVtt(cues).startsWith('WEBVTT')).toBe(true);
  });
});

describe('utilidades de texto', () => {
  it('extrai array JSON de respostas com cercas e texto ao redor', () => {
    expect(extractJsonArray('Aqui:\n```json\n[{"title":"A"}]\n```\nfim')).toEqual([{ title: 'A' }]);
    expect(extractJsonArray('sem json')).toBeNull();
    expect(extractJsonArray('[quebrado')).toBeNull();
  });
  it('normaliza hashtags', () => {
    expect(parseHashtags('#a b, #a ##c')).toEqual(['a', 'b', 'c']);
  });
  it('estima tempo de narração', () => {
    expect(readingStats('um dois três quatro cinco').words).toBe(5);
    expect(readingStats('').seconds).toBe(0);
  });
});

describe('provedores', () => {
  it('não listam modelos fixos e têm links oficiais https', () => {
    for (const p of PROVIDERS) {
      expect(p.docsUrl.startsWith('https://')).toBe(true);
      expect(p.keyUrl.startsWith('https://')).toBe(true);
      expect(p.fields.every((f) => f.secret || !/key|token/i.test(f.key))).toBe(true);
    }
  });
});
