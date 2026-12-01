import type { Character, Composition, Scene, Story, WorldEntry } from '@shared/types';
import { AppError, notFound } from '../core/errors';
import { log } from '../core/logger';
import { getVersion, snapshot } from './versions';
import { getCharacter, getScene, getStory, getWorldEntry, updateCharacter, updateScene, updateStory, updateWorldEntry } from './narrative';
import { getComposition, updateComposition } from './compositions';

/**
 * Restaura uma versão. Antes de restaurar, grava o estado ATUAL como nova
 * versão ("antes da restauração"), garantindo que nada seja perdido.
 */
export function restoreVersion(versionId: string): { entityType: string; entityId: string } {
  const v = getVersion(versionId);
  if (!v) throw notFound('Versão');
  const snap = v.snapshot;
  switch (v.entityType) {
    case 'story': {
      const cur = getStory(v.entityId);
      snapshot('story', cur.id, strip(cur), 'user', 'Antes da restauração');
      updateStory(v.entityId, snap as Partial<Story>, { origin: 'restore', note: `Restaurada a versão ${v.version}` });
      break;
    }
    case 'scene': {
      const cur = getScene(v.entityId);
      snapshot('scene', cur.id, strip(cur), 'user', 'Antes da restauração');
      updateScene(v.entityId, snap as Partial<Scene>, { origin: 'user', note: `Restaurada a versão ${v.version}` });
      break;
    }
    case 'character': {
      const cur = getCharacter(v.entityId);
      snapshot('character', cur.id, strip(cur), 'user', 'Antes da restauração');
      updateCharacter(v.entityId, snap as Partial<Character>, { origin: 'user', note: `Restaurada a versão ${v.version}` });
      break;
    }
    case 'world': {
      const cur = getWorldEntry(v.entityId);
      snapshot('world', cur.id, strip(cur), 'user', 'Antes da restauração');
      updateWorldEntry(v.entityId, snap as Partial<WorldEntry>);
      break;
    }
    case 'composition': {
      const cur = getComposition(v.entityId);
      snapshot('composition', cur.id, strip(cur), 'user', 'Antes da restauração');
      updateComposition(v.entityId, snap as Partial<Composition>, { autosave: false, note: `Restaurada a versão ${v.version}` });
      break;
    }
    default:
      throw new AppError('UNSUPPORTED', `Restauração não suportada para ${v.entityType}.`);
  }
  log({
    category: 'project',
    action: 'version.restore',
    source: 'user',
    status: 'ok',
    message: `Versão ${v.version} restaurada (${v.entityType}).`,
    details: { entityType: v.entityType, entityId: v.entityId, versionId },
  });
  return { entityType: v.entityType, entityId: v.entityId };
}

function strip(o: object): Record<string, unknown> {
  const { id: _i, createdAt: _c, updatedAt: _u, projectId: _p, storyId: _s, position: _pos, ...rest } = o as Record<string, unknown>;
  return rest;
}
