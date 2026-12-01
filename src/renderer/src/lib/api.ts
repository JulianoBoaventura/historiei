import type { IpcChannel, IpcInput, IpcResult } from '@shared/ipc';
import type { IpcEvent } from '@shared/ipc-constants';

export class ApiError extends Error {
  code: string;
  hint?: string;
  constructor(code: string, message: string, hint?: string) {
    super(message);
    this.code = code;
    this.hint = hint;
  }
}

/** Chamada tipada ao processo principal. O tipo de retorno é informado na chamada. */
export async function api<T = unknown, C extends IpcChannel = IpcChannel>(channel: C, input?: IpcInput<C>): Promise<T> {
  if (!window.historiei) throw new ApiError('UNAVAILABLE', 'Ponte com o aplicativo indisponível.');
  const r = (await window.historiei.invoke(channel, input ?? {})) as IpcResult<T>;
  if (!r.ok) throw new ApiError(r.error.code, r.error.message, r.error.hint);
  return r.data;
}

export function onEvent<T>(event: IpcEvent, cb: (payload: T) => void): () => void {
  if (!window.historiei) return () => undefined;
  return window.historiei.on(event, (p) => cb(p as T));
}

export const mediaUrl = (assetId: string) => `historiei-media://asset/${encodeURIComponent(assetId)}`;

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function formatMs(ms: number | null | undefined): string {
  if (ms == null) return '—';
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function formatDate(iso: string | null | undefined, withTime = true): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return withTime ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : d.toLocaleDateString('pt-BR');
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - Date.parse(iso);
  const m = Math.round(diff / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ontem' : `há ${d} dias`;
}
