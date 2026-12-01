import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { INVOKE_CHANNEL, ipcContract, type IpcChannel, type IpcResult } from '@shared/ipc';
import { AppError, toAppError } from '../core/errors';
import { log } from '../core/logger';
import { handlers } from './handlers';

/**
 * Roteador IPC único e validado:
 * 1. Recusa remetentes que não sejam a janela principal com origem confiável.
 * 2. Recusa operações fora do contrato.
 * 3. Valida o payload com Zod antes de chamar o serviço.
 * 4. Converte erros em mensagens seguras (sem segredos e sem stack trace).
 */
export function registerIpc(getWindow: () => BrowserWindow | null, isTrustedUrl: (url: string) => boolean): void {
  ipcMain.handle(INVOKE_CHANNEL, async (event: IpcMainInvokeEvent, channel: unknown, payload: unknown): Promise<IpcResult<unknown>> => {
    const win = getWindow();
    const frameUrl = event.senderFrame?.url ?? '';
    if (!win || event.sender.id !== win.webContents.id || !isTrustedUrl(frameUrl) || event.senderFrame !== win.webContents.mainFrame) {
      log({ level: 'warn', category: 'security', action: 'ipc.rejected', status: 'error', message: 'Chamada IPC recusada: remetente não autorizado.', details: { frameUrl } });
      return { ok: false, error: { code: 'FORBIDDEN', message: 'Remetente não autorizado.' } };
    }
    if (typeof channel !== 'string' || !Object.hasOwn(ipcContract, channel)) {
      return { ok: false, error: { code: 'FORBIDDEN', message: 'Operação desconhecida.' } };
    }
    const ch = channel as IpcChannel;
    const parsed = ipcContract[ch].safeParse(payload ?? {});
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return {
        ok: false,
        error: { code: 'VALIDATION', message: issue ? `${issue.path.join('.') || 'dados'}: ${issue.message}` : 'Dados inválidos.' },
      };
    }
    try {
      const handler = handlers[ch] as (input: unknown, w: BrowserWindow | null) => unknown;
      const data = await handler(parsed.data, win);
      return { ok: true, data };
    } catch (err) {
      const e = toAppError(err);
      if (e.code === 'INTERNAL') {
        log({ level: 'error', category: 'system', action: `ipc.${ch}`, status: 'error', message: `Erro interno em ${ch}: ${e.message}` });
      }
      return { ok: false, error: { code: e.code, message: e.message, hint: e.hint } };
    }
  });
}

export { AppError };
