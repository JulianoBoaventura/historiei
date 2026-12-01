/** Constantes do IPC sem dependências (usadas pelo preload em sandbox). */
export const INVOKE_CHANNEL = 'historiei:invoke';

/** Eventos enviados do processo principal para o renderer. */
export const IPC_EVENTS = ['chat:delta', 'chat:done', 'job:update', 'log:new', 'update:state', 'settings:changed'] as const;
export type IpcEvent = (typeof IPC_EVENTS)[number];
