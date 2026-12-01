import { all, get, run, parseJson } from './database';

/**
 * Mapeador simples linha⇄objeto: snake_case no banco, camelCase no domínio,
 * com colunas JSON e booleanas declaradas explicitamente.
 */
export interface TableSpec {
  table: string;
  json?: string[];
  bool?: string[];
}

const toCamel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const toSnake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

export function rowToObj<T>(spec: TableSpec, row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    const key = toCamel(k);
    if (spec.json?.includes(key)) out[key] = parseJson(v as string | null, null);
    else if (spec.bool?.includes(key)) out[key] = v === 1 || v === true;
    else out[key] = v;
  }
  return out as T;
}

type SqlValue = null | number | string;

function toDb(spec: TableSpec, key: string, v: unknown): SqlValue {
  if (spec.json?.includes(key)) return JSON.stringify(v ?? null);
  if (spec.bool?.includes(key)) return v ? 1 : 0;
  if (v === undefined) return null;
  return v as SqlValue;
}

export function insertObj(spec: TableSpec, obj: Record<string, unknown>): void {
  const keys = Object.keys(obj);
  const cols = keys.map(toSnake);
  run(
    `INSERT INTO ${spec.table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    ...keys.map((k) => toDb(spec, k, obj[k])),
  );
}

export function updateObj(spec: TableSpec, id: string, patch: Record<string, unknown>): number {
  const keys = Object.keys(patch).filter((k) => k !== 'id' && patch[k] !== undefined);
  if (!keys.length) return 0;
  const sets = keys.map((k) => `${toSnake(k)} = ?`).join(', ');
  return run(`UPDATE ${spec.table} SET ${sets} WHERE id = ?`, ...keys.map((k) => toDb(spec, k, patch[k])), id).changes;
}

export function findById<T>(spec: TableSpec, id: string): T | undefined {
  const r = get<Record<string, unknown>>(`SELECT * FROM ${spec.table} WHERE id = ?`, id);
  return r ? rowToObj<T>(spec, r) : undefined;
}

export function findMany<T>(spec: TableSpec, where: string, ...params: SqlValue[]): T[] {
  return all<Record<string, unknown>>(`SELECT * FROM ${spec.table} ${where}`, ...params).map((r) => rowToObj<T>(spec, r));
}
