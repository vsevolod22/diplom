import { generatePath } from 'react-router-dom';

export const ADMIN_APP_ROUTE_PATHS = {
  root: '/admin',
  overview: '/admin',
  companies: '/admin/companies',
  companyDetail: '/admin/companies/:companyId',
  support: '/admin/support',
  about: '/admin/about',
  notFound: '*',
} as const;

export const getAdminAppCompanyDetailPath = (companyId: string) =>
  generatePath(ADMIN_APP_ROUTE_PATHS.companyDetail, { companyId });
