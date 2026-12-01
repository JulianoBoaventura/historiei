import type { AppSettings, TextStyle } from '@shared/types';
import { all, run } from '../db/database';
import { nowIso } from '../core/ids';
import { bus } from '../core/events';
import { log, configureLogger } from '../core/logger';
import { AppError } from '../core/errors';

export const DEFAULT_TEXT_STYLE: TextStyle = {
  fontFamily: 'Inter',
  fontSize: 64,
  color: '#FFFFFF',
  outlineColor: '#000000',
  outlineWidth: 4,
  shadow: true,
  align: 'center',
  position: 'bottom',
};

export const DEFAULT_SETTINGS: AppSettings = {
  onboardingCompleted: false,
  theme: 'dark',
  accentColor: '#8B5CF6',
  fontFamily: 'Inter',
  fontScale: 1,
  locale: 'pt-BR',
  reduceMotion: false,
  confirmCostlyActions: true,
  confirmPublishing: true,
  logPrompts: 'truncated',
  logRetentionDays: 180,
  defaultChatProvider: 'anthropic',
  defaultChatModel: '',
  ffmpegPath: '',
  ffprobePath: '',
  ytDlpPath: '',
  ytDlpCookiesBrowser: '',
  maxConcurrentJobs: 2,
  render: { encoder: 'auto', cpuPreset: 'medium' },
  backup: { autoEnabled: true, intervalHours: 24, retention: 10, directory: '', includeMedia: false },
  updates: { channel: 'stable', autoCheck: true, autoDownload: false },
  pricing: {},
  editor: { defaultPreset: 'tiktok', autosaveSeconds: 20, defaultTextStyle: DEFAULT_TEXT_STYLE },
};

let cache: AppSettings | null = null;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Mescla profunda apenas para chaves conhecidas do padrão (ignora chaves desconhecidas). */
export function mergeKnown<T>(base: T, patch: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) return base;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in base)) {
      // 'pricing' é um mapa livre
      continue;
    }
    const cur = (base as Record<string, unknown>)[k];
    if (k === 'pricing' && isPlainObject(v)) {
      out[k] = sanitizePricing(v);
    } else if (isPlainObject(cur) && isPlainObject(v)) {
      out[k] = mergeKnown(cur, v);
    } else if (typeof cur === typeof v || cur === null) {
      out[k] = v;
    }
  }
  return out as T;
}

function sanitizePricing(v: Record<string, unknown>): AppSettings['pricing'] {
  const out: AppSettings['pricing'] = {};
  for (const [k, p] of Object.entries(v)) {
    if (!isPlainObject(p)) continue;
    const i = Number(p.inputPerMTok);
    const o = Number(p.outputPerMTok);
    if (Number.isFinite(i) && Number.isFinite(o) && i >= 0 && o >= 0 && k.length < 300) {
      out[k] = { inputPerMTok: i, outputPerMTok: o };
    }
  }
  return out;
}

export function getSettings(): AppSettings {
  if (cache) return cache;
  const rows = all<{ key: string; value: string }>('SELECT key, value FROM settings');
  const stored: Record<string, unknown> = {};
  for (const r of rows) {
    try {
      stored[r.key] = JSON.parse(r.value);
    } catch {
      /* valor corrompido: ignora e usa padrão */
    }
  }
  cache = mergeKnown(structuredClone(DEFAULT_SETTINGS), stored);
  configureLogger({ promptPolicy: cache.logPrompts });
  return cache;
}

export function updateSettings(patch: Record<string, unknown>): AppSettings {
  const current = getSettings();
  const next = mergeKnown(structuredClone(current), patch);
  validateSettings(next);
  const changedKeys: string[] = [];
  for (const key of Object.keys(next) as (keyof AppSettings)[]) {
    const a = JSON.stringify(current[key]);
    const b = JSON.stringify(next[key]);
    if (a !== b) {
      run(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
        key,
        b,
        nowIso(),
      );
      changedKeys.push(key);
    }
  }
  cache = next;
  configureLogger({ promptPolicy: next.logPrompts });
  if (changedKeys.length) {
    log({
      category: 'settings',
      action: 'settings.update',
      source: 'user',
      status: 'ok',
      message: `Configurações alteradas: ${changedKeys.join(', ')}`,
      details: { keys: changedKeys },
    });
    bus.emitToRenderer('settings:changed', next);
  }
  return next;
}

function validateSettings(s: AppSettings): void {
  if (!['dark', 'light', 'system'].includes(s.theme)) throw new AppError('VALIDATION', 'Tema inválido.');
  if (!['pt-BR', 'en', 'es'].includes(s.locale)) throw new AppError('VALIDATION', 'Idioma inválido.');
  if (s.fontScale < 0.75 || s.fontScale > 1.5) throw new AppError('VALIDATION', 'Escala de fonte deve ficar entre 75% e 150%.');
  if (s.maxConcurrentJobs < 1 || s.maxConcurrentJobs > 8) throw new AppError('VALIDATION', 'Tarefas simultâneas: entre 1 e 8.');
  if (s.logRetentionDays < 1) throw new AppError('VALIDATION', 'Retenção de logs inválida.');
  if (s.backup.retention < 1 || s.backup.retention > 200) throw new AppError('VALIDATION', 'Retenção de backups: entre 1 e 200.');
  if (s.backup.intervalHours < 1) throw new AppError('VALIDATION', 'Intervalo de backup inválido.');
  if (!/^#[0-9a-fA-F]{6}$/.test(s.accentColor)) throw new AppError('VALIDATION', 'Cor de destaque deve estar no formato #RRGGBB.');
  if (!['stable', 'beta', 'development'].includes(s.updates.channel)) throw new AppError('VALIDATION', 'Canal de atualização inválido.');
}

export function resetSettingsCacheForTesting(): void {
  cache = null;
}
