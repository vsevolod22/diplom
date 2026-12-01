import { lazy } from 'react';

// @index(['./**/*Page.tsx'], (f, _) => `export const ${_.pascalCase(f.name)} = lazy(() => import('${f.path}'));`)
export const AdminAboutPage = lazy(() => import('./about/AdminAboutPage'));
export const AdminOverviewPage = lazy(() => import('./overview/AdminOverviewPage'));
export const AdminCompaniesPage = lazy(() => import('./companies/AdminCompaniesPage'));
export const AdminCompanyDetailsPage = lazy(() => import('./companies/detail/AdminCompanyDetailsPage'));
export const AdminSupportPage = lazy(() => import('./support/AdminSupportPage'));
// @endindex
