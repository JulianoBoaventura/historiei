import { DEFAULT_SETTINGS, getSettings, mergeKnown, updateSettings } from '../../../src/main/services/settings';
import { setupTestData } from './helpers';

describe('configurações', () => {
  it('mescla somente chaves conhecidas e com tipo correto', () => {
    const out = mergeKnown(structuredClone(DEFAULT_SETTINGS), { theme: 'light', inexistente: 1, fontScale: 'grande', backup: { retention: 3, intruso: true } });
    expect(out.theme).toBe('light');
    expect((out as unknown as Record<string, unknown>).inexistente).toBeUndefined();
    expect(out.fontScale).toBe(DEFAULT_SETTINGS.fontScale);
    expect(out.backup.retention).toBe(3);
    expect((out.backup as unknown as Record<string, unknown>).intruso).toBeUndefined();
  });
  it('sanitiza a tabela de preços', () => {
    const out = mergeKnown(structuredClone(DEFAULT_SETTINGS), { pricing: { 'a:b': { inputPerMTok: 1, outputPerMTok: 2 }, 'x:y': { inputPerMTok: -1, outputPerMTok: 2 }, 'z:w': 'lixo' } });
    expect(Object.keys(out.pricing)).toEqual(['a:b']);
  });
  it('persiste e relê do banco', () => {
    const t = setupTestData();
    try {
      updateSettings({ theme: 'light', backup: { retention: 7 } });
      const s = getSettings();
      expect(s.theme).toBe('light');
      expect(s.backup.retention).toBe(7);
      expect(s.backup.autoEnabled).toBe(DEFAULT_SETTINGS.backup.autoEnabled);
    } finally {
      t.cleanup();
    }
  });
});
