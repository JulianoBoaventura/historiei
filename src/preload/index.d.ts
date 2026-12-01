import type { HistorieiBridge } from './index';

declare global {
  interface Window {
    historiei: HistorieiBridge;
  }
}
export {};
