import {
  CompanyPage,
  CreateMeetingPage,
  HelpCenterPage,
  MainPage,
  MeetingPage,
  MeetingsPage,
  ProjectDetailsPage,
  ProjectsPage,
  SettingsPage,
  UploadMeetingPage,
} from '@/pages/dashboard';
import type { RouteObject } from 'react-router-dom';

/**
 * Идентификатор layout-роута кабинета.
 * Используется для чтения данных загрузчика через `useRouteLoaderData`.
 */
export const DASHBOARD_LAYOUT_ROUTE_ID = 'dashboard-layout';

/**
 * Дочерние маршруты кабинета.
 * Ключи объекта нужны только как стабильные имена в коде, фактические пути задаются в `path`.
 */
export const DASHBOARD_ROUTES = {
  index: {
    index: true,
    element: <MainPage />,
  },
  settings: {
    path: 'settings',
    element: <SettingsPage />,
  },
  meetings: {
    path: 'meetings',
    element: <MeetingsPage />,
  },
  meetingCreate: {
    path: 'meetings/create',
    element: <CreateMeetingPage />,
  },
  meetingCreateWithLoad: {
    path: 'meetings/upload',
    element: <UploadMeetingPage />,
  },
  meetingView: {
    path: 'meetings/:id',
    element: <MeetingPage />,
  },
  projects: {
    path: 'projects',
    element: <ProjectsPage />,
  },
  projectDetails: {
    path: 'projects/:projectId',
    element: <ProjectDetailsPage />,
  },
  company: {
    path: 'company',
    element: <CompanyPage />,
  },
  helpCenter: {
    path: 'help-center',
    element: <HelpCenterPage />,
  },
} satisfies Record<string, RouteObject>;
