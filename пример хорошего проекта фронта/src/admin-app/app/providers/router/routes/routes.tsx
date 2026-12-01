import type { RouteObject } from 'react-router-dom';
import { Navigate } from 'react-router-dom';
import {
  AdminAboutPage,
  AdminCompaniesPage,
  AdminCompanyDetailsPage,
  AdminOverviewPage,
  AdminSupportPage,
} from '../../../../pages';
import { ADMIN_APP_ROUTE_PATHS } from '../../../../shared/config/route-paths';

/**
 * Идентификатор layout-роута standalone admin.
 * Используется для чтения текущего пользователя из loader.
 */
export const ADMIN_LAYOUT_ROUTE_ID = 'admin-layout';

const toChildPath = (path: string): string => path.replace(/^\/admin\/?/, '');

/**
 * Дочерние маршруты standalone admin.
 */
export const ADMIN_ROUTES = {
  index: {
    index: true,
    element: <AdminOverviewPage />,
  },
  companies: {
    path: toChildPath(ADMIN_APP_ROUTE_PATHS.companies),
    element: <AdminCompaniesPage />,
  },
  companyDetails: {
    path: toChildPath(ADMIN_APP_ROUTE_PATHS.companyDetail),
    element: <AdminCompanyDetailsPage />,
  },
  support: {
    path: toChildPath(ADMIN_APP_ROUTE_PATHS.support),
    element: <AdminSupportPage />,
  },
  about: {
    path: toChildPath(ADMIN_APP_ROUTE_PATHS.about),
    element: <AdminAboutPage />,
  },
} satisfies Record<string, RouteObject>;
