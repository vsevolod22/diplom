import { ADMIN_APP_ROUTE_PATHS } from './route-paths';

export interface AdminAppNavigationItem {
  description: string;
  label: string;
  to: string;
}

export const ADMIN_APP_NAVIGATION_ITEMS: AdminAppNavigationItem[] = [
  {
    label: 'Обзор',
    to: ADMIN_APP_ROUTE_PATHS.overview,
    description: 'Разделы приложения и доступные маршруты.',
  },
  {
    label: 'Компании',
    to: ADMIN_APP_ROUTE_PATHS.companies,
    description: 'Реестр компаний и карточки.',
  },
  {
    label: 'Обращения',
    to: ADMIN_APP_ROUTE_PATHS.support,
    description: 'Очередь обращений и обработка статусов.',
  },
  {
    label: 'О нас',
    to: ADMIN_APP_ROUTE_PATHS.about,
    description: 'Назначение панели и сводка реализации.',
  },
];
