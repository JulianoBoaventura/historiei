import { api, ApiError } from './api';
import { confirmDialog } from '../components/dialogs';
import type { IpcChannel, IpcInput } from '@shared/ipc';

/**
 * Executa uma ação que pode gerar custo. Se o processo principal pedir
 * confirmação (CONFIRMATION_REQUIRED), pergunta ao usuário e reenvia com confirmCost.
 */
export async function withCostConfirm<T, C extends IpcChannel>(channel: C, input: IpcInput<C> & { confirmCost?: boolean }): Promise<T | null> {
  try {
    return await api<T, C>(channel, input);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'CONFIRMATION_REQUIRED') {
      const ok = await confirmDialog({ title: 'Confirmar uso de API paga', message: `${err.message}\n\n${err.hint ?? ''}`, confirmLabel: 'Continuar' });
      if (!ok) return null;
      return api<T, C>(channel, { ...input, confirmCost: true } as IpcInput<C>);
    }
    throw err;
  }
}
