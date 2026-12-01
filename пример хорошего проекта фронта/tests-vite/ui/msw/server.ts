import { setupServer } from 'msw/node';
import { companyHandlers } from '../company/msw/company.handlers';
import { authHandlers } from '../auth/msw/auth.handlers';
import { notificationsHandlers } from '../notifications/msw/notifications.handlers';
import { projectsHandlers } from '../projects/msw/projects.handlers';
import { settingsHandlers } from '../settings/msw/settings.handlers';

export const server = setupServer(
  ...authHandlers,
  ...companyHandlers,
  ...notificationsHandlers,
  ...projectsHandlers,
  ...settingsHandlers,
);
