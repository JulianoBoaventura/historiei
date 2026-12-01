/**
 * Redação de segredos para logs, diagnósticos e mensagens de erro.
 * Regra: na dúvida, redigir. Nunca registrar chaves, tokens, senhas ou cookies.
 */

const SENSITIVE_KEY = /(api[-_]?key|apikey|secret|token|password|passwd|authorization|cookie|session|bearer|credential|private[-_]?key|x-api-key)/i;

const PATTERNS: Array<[RegExp, string]> = [
  [/sk-ant-[A-Za-z0-9_-]{8,}/g, 'sk-ant-***'],
  [/sk-or-[A-Za-z0-9_-]{8,}/g, 'sk-or-***'],
  [/sk-(proj-)?[A-Za-z0-9_-]{16,}/g, 'sk-***'],
  [/AIza[0-9A-Za-z_-]{20,}/g, 'AIza***'],
  [/(sk|pk|rk)_(live|test)_[A-Za-z0-9]{8,}/g, '$1_$2_***'],
  [/gh[pousr]_[A-Za-z0-9]{20,}/g, 'gh*_***'],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/g, 'xox*-***'],
  [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, '<jwt-redigido>'],
  [/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1***'],
  [/([?&](?:key|api_key|apikey|token|access_token|signature|sig)=)[^&\s"']+/gi, '$1***'],
];

export function redactString(input: string): string {
  let out = input;
  for (const [re, rep] of PATTERNS) out = out.replace(re, rep);
  return out;
}

export function redact<T>(value: T, depth = 0): T {
  if (depth > 8) return '[profundidade-máxima]' as unknown as T;
  if (value == null) return value;
  if (typeof value === 'string') return redactString(value) as unknown as T;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1)) as unknown as T;
  if (value instanceof Error) {
    return { name: value.name, message: redactString(value.message) } as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY.test(k) ? '***' : redact(v, depth + 1);
    }
    return out as T;
  }
  return value;
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}… [+${text.length - max} caracteres]`;
}
