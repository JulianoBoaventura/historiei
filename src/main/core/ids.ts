import { randomUUID } from 'node:crypto';

/** Gera IDs curtos e ordenáveis por tempo (prefixo de timestamp + aleatório). */
export function newId(prefix = ''): string {
  const ts = Date.now().toString(36).padStart(9, '0');
  const rand = randomUUID().replace(/-/g, '').slice(0, 12);
  return `${prefix}${ts}${rand}`;
}

export function newCorrelationId(): string {
  return `cor_${newId()}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}
