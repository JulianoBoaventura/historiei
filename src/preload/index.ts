import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { INVOKE_CHANNEL, IPC_EVENTS, type IpcEvent } from '../shared/ipc-constants';

/**
 * Preload mínimo: expõe apenas `invoke` (um canal, validado no processo principal)
 * e a assinatura de eventos de uma lista fixa. Nenhuma API do Node é exposta.
 */
const api = {
  invoke: (channel: string, payload?: unknown) => ipcRenderer.invoke(INVOKE_CHANNEL, channel, payload),
  on: (event: IpcEvent, listener: (payload: unknown) => void): (() => void) => {
    if (!IPC_EVENTS.includes(event)) throw new Error('Evento não permitido');
    const wrapped = (_e: IpcRendererEvent, payload: unknown) => listener(payload);
    ipcRenderer.on(event, wrapped);
    return () => ipcRenderer.removeListener(event, wrapped);
  },
};

contextBridge.exposeInMainWorld('historiei', api);

export type HistorieiBridge = typeof api;
