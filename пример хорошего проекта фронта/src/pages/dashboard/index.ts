import { lazy } from 'react';

import { lazyPageWithNamespaces } from '@/shared/config/i18n/lazy-page-with-namespaces';

// @index(['./**/*Page.tsx'], (f, _) => `export const ${_.pascalCase(f.name)} = lazy(() => import('${f.path}'));`)
export const MainPage = lazy(() => import('./main/MainPage'));
export const MeetingsPage = lazy(() => import('./meeting/list/MeetingsPage'));
export const CreateMeetingPage = lazyPageWithNamespaces(
  () => import('./meeting/create/CreateMeetingsPage'),
  ['meetings', 'project', 'participants', 'global'],
);
export const MeetingPage = lazyPageWithNamespaces(
  () => import('./meeting/view/MeetingPage'),
  ['meetings', 'project', 'participants', 'global', 'ai-chat', 'share'],
);
export const UploadMeetingPage = lazyPageWithNamespaces(
  () => import('./meeting/upload/UploadMeetingPage'),
  ['meetings', 'project', 'participants', 'global'],
);
export const ProjectsPage = lazy(() => import('./projects/ProjectsPage'));
export const ProjectDetailsPage = lazyPageWithNamespaces(
  () => import('./project-details/ProjectDetailsPage'),
  ['project', 'meetings', 'main', 'participants', 'global', 'ai-chat'],
);
export const SettingsPage = lazy(() => import('./settings/SettingsPage'));
export const CompanyPage = lazy(() => import('./company/CompanyPage'));
export const HelpCenterPage = lazy(() => import('./help-center/HelpCenterPage'));
// @endindex
