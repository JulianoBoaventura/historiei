import { redactString } from './redact';

export type ErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'FORBIDDEN'
  | 'NOT_CONFIGURED'
  | 'AUTH'
  | 'RATE_LIMIT'
  | 'QUOTA'
  | 'PROVIDER_UNAVAILABLE'
  | 'PROVIDER_ERROR'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'CANCELLED'
  | 'CONFIRMATION_REQUIRED'
  | 'UNSUPPORTED'
  | 'FFMPEG'
  | 'IO'
  | 'INTERNAL';

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly hint?: string;
  readonly details?: Record<string, unknown>;
  readonly retryable: boolean;

  constructor(
    code: ErrorCode,
    message: string,
    opts: { hint?: string; details?: Record<string, unknown>; cause?: unknown; retryable?: boolean } = {},
  ) {
    super(message, { cause: opts.cause });
    this.name = 'AppError';
    this.code = code;
    this.hint = opts.hint;
    this.details = opts.details;
    this.retryable = opts.retryable ?? false;
  }
}

export const notFound = (what: string) => new AppError('NOT_FOUND', `${what} não encontrado(a).`);

export function notConfigured(providerLabel: string): AppError {
  return new AppError('NOT_CONFIGURED', `${providerLabel} não está configurado.`, {
    hint: 'Abra Configurações → Provedores e cadastre a credencial. Depois use "Testar conexão".',
  });
}

/** Converte qualquer erro em AppError sem vazar segredos. */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err && typeof err === 'object') {
    const e = err as { name?: string; message?: string; status?: number; code?: string };
    const msg = redactString(String(e.message ?? 'Erro desconhecido'));
    if (e.name === 'AbortError' || e.name === 'APIUserAbortError') {
      return new AppError('CANCELLED', 'Operação cancelada.');
    }
    const status = typeof e.status === 'number' ? e.status : undefined;
    if (status === 401 || status === 403) {
      return new AppError('AUTH', 'O provedor recusou a credencial (não autorizado).', {
        hint: 'Verifique se a chave está correta, ativa e com permissão para este recurso.',
        details: { status },
        cause: err,
      });
    }
    if (status === 402) {
      return new AppError('QUOTA', 'O provedor informou falta de créditos ou pagamento pendente.', {
        hint: 'Verifique saldo/cobrança na conta do provedor.',
        details: { status },
      });
    }
    if (status === 429) {
      return new AppError('RATE_LIMIT', 'Limite de requisições do provedor atingido.', {
        hint: 'Aguarde alguns instantes e tente novamente, ou verifique os limites da sua conta.',
        details: { status },
        retryable: true,
      });
    }
    if (status === 404) {
      return new AppError('PROVIDER_ERROR', `Recurso ou modelo não encontrado no provedor: ${msg}`, {
        hint: 'Confira se o modelo selecionado está disponível para sua conta (atualize a lista de modelos).',
        details: { status },
      });
    }
    if (status === 400 || status === 422) {
      return new AppError('PROVIDER_ERROR', `O provedor recusou a requisição: ${msg}`, { details: { status } });
    }
    if (status !== undefined && status >= 500) {
      return new AppError('PROVIDER_UNAVAILABLE', 'O provedor está indisponível no momento.', {
        hint: 'Tente novamente em alguns minutos.',
        details: { status },
        retryable: true,
      });
    }
    if (e.name === 'APIConnectionTimeoutError' || e.code === 'ETIMEDOUT' || e.name === 'TimeoutError') {
      return new AppError('TIMEOUT', 'Tempo limite excedido ao contatar o serviço.', { retryable: true });
    }
    if (
      e.name === 'APIConnectionError' ||
      e.code === 'ENOTFOUND' ||
      e.code === 'ECONNREFUSED' ||
      e.code === 'ECONNRESET' ||
      /fetch failed/i.test(msg)
    ) {
      return new AppError('NETWORK', 'Falha de rede ao contatar o serviço.', {
        hint: 'Verifique sua conexão com a internet, proxy ou firewall.',
        retryable: true,
      });
    }
    return new AppError('INTERNAL', msg, { cause: err });
  }
  return new AppError('INTERNAL', redactString(String(err)));
}
