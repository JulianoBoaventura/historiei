import { EventEmitter } from 'node:events';
import type { IpcEvent } from '@shared/ipc';

/**
 * Barramento interno. O módulo de janela assina e repassa ao renderer
 * somente os eventos da lista IPC_EVENTS.
 */
class Bus extends EventEmitter {
  emitToRenderer(event: IpcEvent, payload: unknown): void {
    this.emit('renderer', event, payload);
  }
}

export const bus = new Bus();
bus.setMaxListeners(50);
