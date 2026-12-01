/// <reference types="vite/client" />
/// <reference types="vite-plugin-svgr/client" />

import 'i18next';
import 'react-router-dom';
import { Language } from '@shared/constants/language';

interface ImportMetaEnv {
  readonly VITE_APP_MODE: string;
  readonly VITE_API_BASE_URL: string;
  readonly VITE_WS_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module 'i18next' {
  interface i18n {
    language: Language;
  }
}
declare module 'react-router-dom' {
  // Включает типизацию middleware-контекста в Data Router.
  interface Future {
    v8_middleware: true;
  }
}

export {};

declare module 'react-scan' {
  export type ScanOptions = {
    enabled?: boolean;
    log?: boolean;
  };

  export function scan(options?: ScanOptions): void;
}
