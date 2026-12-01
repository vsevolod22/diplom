import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

const currentDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(currentDir, '../../..');

const readLocaleNamespace = (namespace: string) => {
  const source = readFileSync(resolve(repoRoot, `public/locales/ru/${namespace}.json`), 'utf8');
  return JSON.parse(source) as Record<string, unknown>;
};

export const testI18n = i18next.createInstance();

void testI18n.use(initReactI18next).init({
  lng: 'ru',
  fallbackLng: 'ru',
  supportedLngs: ['ru'],
  defaultNS: 'company',
  ns: ['company', 'global', 'auth', 'help-center', 'notifications', 'project', 'settings', 'participants'],
  resources: {
    ru: {
      company: readLocaleNamespace('company'),
      global: readLocaleNamespace('global'),
      auth: readLocaleNamespace('auth'),
      'help-center': readLocaleNamespace('help-center'),
      notifications: readLocaleNamespace('notifications'),
      project: readLocaleNamespace('project'),
      settings: readLocaleNamespace('settings'),
      participants: readLocaleNamespace('participants'),
    },
  },
  interpolation: {
    escapeValue: false,
  },
  initImmediate: false,
});
