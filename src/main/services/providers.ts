import type { ModelInfo, ProviderStatus } from '@shared/types';
import { PROVIDERS, getProviderDef } from '@shared/providers';
import { get, run, parseJson } from '../db/database';
import { nowIso } from '../core/ids';
import { AppError, toAppError } from '../core/errors';
import { log } from '../core/logger';
import { hasCredential } from './credentials';
import { chatProviderIds, getChatProvider } from '../providers/ai/registry';
import { getTtsProvider } from '../providers/audio';
import { testZernio } from './publishing';

interface StateRow {
  provider_id: string;
  last_test_ok: number | null;
  last_test_at: string | null;
  last_test_message: string | null;
  models_cache: string | null;
  models_cached_at: string | null;
}

function upsertState(id: string, patch: Partial<StateRow>): void {
  const cur = get<StateRow>('SELECT * FROM provider_state WHERE provider_id = ?', id);
  const next = { provider_id: id, last_test_ok: null, last_test_at: null, last_test_message: null, models_cache: null, models_cached_at: null, ...cur, ...patch };
  run(
    `INSERT INTO provider_state (provider_id, last_test_ok, last_test_at, last_test_message, models_cache, models_cached_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(provider_id) DO UPDATE SET last_test_ok = excluded.last_test_ok, last_test_at = excluded.last_test_at,
       last_test_message = excluded.last_test_message, models_cache = excluded.models_cache, models_cached_at = excluded.models_cached_at`,
    next.provider_id, next.last_test_ok, next.last_test_at, next.last_test_message, next.models_cache, next.models_cached_at,
  );
}

export function providerStatuses(): ProviderStatus[] {
  return PROVIDERS.map((p) => {
    const st = get<StateRow>('SELECT * FROM provider_state WHERE provider_id = ?', p.id);
    return {
      id: p.id,
      label: p.label,
      kind: p.capabilities,
      configured: hasCredential(p.id),
      lastTest: st?.last_test_at ? { ok: Boolean(st.last_test_ok), at: st.last_test_at, message: st.last_test_message ?? '' } : null,
      docsUrl: p.docsUrl,
      keyUrl: p.keyUrl,
      notes: p.notes,
    };
  });
}

/** Teste explícito de conexão — usa somente listagens (sem gerar conteúdo nem custo). */
export async function testProvider(id: string): Promise<{ ok: boolean; message: string }> {
  const def = getProviderDef(id);
  if (!def) throw new AppError('VALIDATION', `Provedor desconhecido: ${id}`);
  const t0 = Date.now();
  try {
    let message: string;
    if (chatProviderIds().includes(id)) message = await getChatProvider(id).testConnection();
    else if (id === 'elevenlabs') {
      const voices = await getTtsProvider('elevenlabs').voices();
      message = `Conexão OK. ${voices.length} voz(es) disponível(is).`;
    } else if (id === 'zernio') message = await testZernio();
    else throw new AppError('UNSUPPORTED', 'Teste não disponível para este provedor.');
    upsertState(id, { last_test_ok: 1, last_test_at: nowIso(), last_test_message: message });
    log({ category: 'credentials', action: 'provider.test', source: 'user', status: 'ok', durationMs: Date.now() - t0, message: `${def.label}: ${message}` });
    return { ok: true, message };
  } catch (err) {
    const e = toAppError(err);
    const message = e.hint ? `${e.message} ${e.hint}` : e.message;
    upsertState(id, { last_test_ok: 0, last_test_at: nowIso(), last_test_message: message });
    log({ level: 'error', category: 'credentials', action: 'provider.test', source: 'user', status: 'error', durationMs: Date.now() - t0, message: `${def.label}: ${message}` });
    return { ok: false, message };
  }
}

/** Catálogo de modelos de chat — vem da API do provedor, com cache local de 12 h. */
export async function chatModels(id: string, refresh: boolean): Promise<ModelInfo[]> {
  const st = get<StateRow>('SELECT * FROM provider_state WHERE provider_id = ?', id);
  if (!refresh && st?.models_cache && st.models_cached_at && Date.now() - Date.parse(st.models_cached_at) < 12 * 3600_000) {
    return parseJson<ModelInfo[]>(st.models_cache, []);
  }
  const models = await getChatProvider(id).listModels();
  upsertState(id, { models_cache: JSON.stringify(models), models_cached_at: nowIso() });
  return models;
}
