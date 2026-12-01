import '@testing-library/jest-dom/vitest';

import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

import {
  configureApiAuth,
  kubbAuthRequestClient,
  kubbPublicRequestClient,
  resetAuthMiddlewarePort,
} from '../../../src/shared/api/request-client';
import { server } from '../msw/server';
import { resetCompanyScenario } from '../company/msw/company.scenario';
import { useHelpCenterFlowStore } from '../../../src/features/help-center/model/store/store';
import { resetNotificationsScenario } from '../notifications/msw/notifications.scenario';
import { resetProjectsScenario } from '../projects/msw/projects.scenario';
import { resetSettingsScenario } from '../settings/msw/settings.scenario';
import { installDomPolyfills } from './install-dom-polyfills';
import { resetMockCurrentUser } from './mock-current-user';

installDomPolyfills();

// Сохраняет единый интерфейс моков в проектах, где встречается Jest-style API.
(globalThis as typeof globalThis & { jest: typeof vi }).jest = vi;

beforeAll(() => {
  configureApiAuth({
    getAccessToken: () => 'test-access-token',
    onUnauthorized: () => undefined,
  });

  kubbAuthRequestClient.setConfig({ baseURL: 'http://localhost' });
  kubbPublicRequestClient.setConfig({ baseURL: 'http://localhost' });

  server.listen({ onUnhandledRequest: 'error' });
});

beforeEach(() => {
  resetMockCurrentUser();
  resetCompanyScenario();
  resetNotificationsScenario();
  resetProjectsScenario();
  resetSettingsScenario();
  useHelpCenterFlowStore.setState({ isSupportOpen: false });
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

afterAll(() => {
  server.close();
  resetAuthMiddlewarePort();
  kubbAuthRequestClient.setConfig({});
  kubbPublicRequestClient.setConfig({});
});
