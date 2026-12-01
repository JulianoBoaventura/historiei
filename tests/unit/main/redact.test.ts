import { redact, redactString, truncate } from '../../../src/main/core/redact';

describe('redact', () => {
  it('remove chaves de API conhecidas de textos', () => {
    const s = redactString('anthropic sk-ant-api03-abcdefghijklmnopqrstuv e openai sk-proj-ABCDEFGHIJKLMNOPQRSTUVWX e google AIzaSyA1234567890abcdefghijklmnopqrs');
    expect(s).not.toMatch(/sk-ant-api03-abc/);
    expect(s).not.toMatch(/sk-proj-ABC/);
    expect(s).not.toMatch(/AIzaSyA123/);
  });
  it('remove Bearer tokens', () => {
    expect(redactString('Authorization: Bearer abc.def.ghijklmnop1234567890')).not.toContain('abc.def.ghijklmnop1234567890');
  });
  it('redige campos sensíveis em objetos aninhados', () => {
    const out = redact({ apiKey: 'segredo123456', nested: { password: 'x', token: 'y', ok: 'visível' }, list: [{ authorization: 'z' }] }) as Record<string, any>;
    expect(JSON.stringify(out)).not.toMatch(/segredo123456|"x"|"y"|"z"/);
    expect(out.nested.ok).toBe('visível');
  });
  it('trunca textos longos', () => {
    expect(truncate('a'.repeat(50), 10)).toBe(`${'a'.repeat(10)}… [+40 caracteres]`);
    expect(truncate('curto', 10)).toBe('curto');
  });
});
