import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

import i18n from './i18n';

type LazyPageModule<T extends ComponentType<any>> = {
  default: T;
};

/**
 * Предзагружает нужные пространства переводов до монтирования ленивой страницы,
 * чтобы route-level Suspense не срабатывал повторно после локальных скелетонов.
 */
export const lazyPageWithNamespaces = <T extends ComponentType<any>>(
  importer: () => Promise<LazyPageModule<T>>,
  namespaces: string[],
): LazyExoticComponent<T> =>
  lazy(async () => {
    await i18n.loadNamespaces(namespaces);
    return importer();
  });
