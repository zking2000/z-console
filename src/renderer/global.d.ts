import type { ZConsoleAPI } from '@shared/types';

declare global {
  interface Window {
    zconsole: ZConsoleAPI;
  }
}

export {};
