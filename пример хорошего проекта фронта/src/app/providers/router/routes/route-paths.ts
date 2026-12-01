import { generatePath } from 'react-router-dom';

export const DASHBOARD_ROUTE_PATHS = {
  home: '/',
  settings: '/settings',
  meetings: '/meetings',
  meetingCreate: '/meetings/create',
  meetingUpload: '/meetings/upload',
  meetingView: '/meetings/:id',
  projects: '/projects',
  projectDetails: '/projects/:projectId',
  company: '/company',
  helpCenter: '/help-center',
} as const;

export const ADMIN_ROUTE_PATHS = {
  overview: '/admin',
  companies: '/admin/companies',
  companyDetails: '/admin/companies/:companyId',
  support: '/admin/support',
  about: '/admin/about',
} as const;

export const getAdminCompanyDetailsPath = (companyId: string): string =>
  generatePath(ADMIN_ROUTE_PATHS.companyDetails, { companyId });

export const isAdminRoutePath = (pathname: string): boolean =>
  pathname === ADMIN_ROUTE_PATHS.overview || pathname.startsWith('/admin/');
