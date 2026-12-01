/** Utilidades de texto puras, usadas no processo principal e no renderer. */

/** Extrai o primeiro array JSON de uma resposta (tolerante a cercas ```json). */
export function extractJsonArray(text: string): unknown[] | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1]! : text;
  const start = candidate.indexOf('[');
  const end = candidate.lastIndexOf(']');
  if (start < 0 || end <= start) return null;
  try {
    const v = JSON.parse(candidate.slice(start, end + 1));
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/** Separa hashtags de um texto livre ("#a #b, c") em lista normalizada sem duplicatas. */
export function parseHashtags(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    const t = raw.replace(/^#+/, '').trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

/** Contagem aproximada de palavras e tempo de narração (≈ 150 palavras/min em pt-BR). */
export function readingStats(text: string, wpm = 150): { words: number; seconds: number } {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return { words, seconds: Math.round((words / wpm) * 60) };
}

/** Converte número digitado em pt-BR ("1,5", "1.234,5") ou com ponto ("1.5"). Vazio ou inválido → null. */
export function parseNumberBr(text: string): number | null {
  const t = text.trim().replace(/\s/g, '');
  if (!t) return null;
  // "1.234,5" → 1234.5 ; "1,5" → 1.5 ; "1.5" → 1.5
  const normalized = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}
