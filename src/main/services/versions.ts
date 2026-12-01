import type { VersionedEntity, VersionRecord } from '@shared/types';
import { all, get, run, parseJson } from '../db/database';
import { newId, nowIso } from '../core/ids';

interface Row {
  id: string;
  entity_type: VersionedEntity;
  entity_id: string;
  version: number;
  origin: VersionRecord['origin'];
  note: string;
  snapshot: string;
  created_at: string;
}

const toRecord = (r: Row): VersionRecord => ({
  id: r.id,
  entityType: r.entity_type,
  entityId: r.entity_id,
  version: r.version,
  origin: r.origin,
  note: r.note,
  snapshot: parseJson(r.snapshot, {}),
  createdAt: r.created_at,
});

/** Mantém no máximo N versões automáticas por entidade (versões manuais nunca são apagadas). */
const MAX_AUTOSAVES = 50;

/**
 * Grava um snapshot. Ignora se for idêntico à última versão (evita ruído).
 */
export function snapshot(
  entityType: VersionedEntity,
  entityId: string,
  data: Record<string, unknown>,
  origin: VersionRecord['origin'] = 'user',
  note = '',
): VersionRecord | null {
  const last = get<Row>(
    'SELECT * FROM versions WHERE entity_type = ? AND entity_id = ? ORDER BY version DESC LIMIT 1',
    entityType,
    entityId,
  );
  const json = JSON.stringify(data);
  if (last && last.snapshot === json) {
    // Conteúdo idêntico: uma versão manual "promove" a última versão automática (não cria duplicata).
    if (origin !== 'autosave' && note) {
      run('UPDATE versions SET origin = ?, note = ? WHERE id = ?', origin, note, last.id);
      return getVersion(last.id) ?? null;
    }
    return null;
  }
  const version = (last?.version ?? 0) + 1;
  const id = newId('ver_');
  run(
    'INSERT INTO versions (id, entity_type, entity_id, version, origin, note, snapshot, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    id,
    entityType,
    entityId,
    version,
    origin,
    note,
    json,
    nowIso(),
  );
  if (origin === 'autosave') {
    run(
      `DELETE FROM versions WHERE entity_type = ? AND entity_id = ? AND origin = 'autosave' AND id NOT IN (
         SELECT id FROM versions WHERE entity_type = ? AND entity_id = ? AND origin = 'autosave' ORDER BY version DESC LIMIT ?)`,
      entityType,
      entityId,
      entityType,
      entityId,
      MAX_AUTOSAVES,
    );
  }
  return getVersion(id)!;
}

export function listVersions(entityType: VersionedEntity, entityId: string): VersionRecord[] {
  return all<Row>(
    'SELECT * FROM versions WHERE entity_type = ? AND entity_id = ? ORDER BY version DESC LIMIT 500',
    entityType,
    entityId,
  ).map(toRecord);
}

export function getVersion(id: string): VersionRecord | undefined {
  const r = get<Row>('SELECT * FROM versions WHERE id = ?', id);
  return r ? toRecord(r) : undefined;
}

export function deleteVersionsOf(entityType: VersionedEntity, entityId: string): void {
  run('DELETE FROM versions WHERE entity_type = ? AND entity_id = ?', entityType, entityId);
}
