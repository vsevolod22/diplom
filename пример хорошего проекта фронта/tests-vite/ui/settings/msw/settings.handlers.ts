import { http, HttpResponse } from 'msw';

import {
  notificationSettingsListSettingsApiV1NotificationSettingsQueryResponseSchema,
  notificationSettingsUpdateSettingsApiV1NotificationSettingsMutationRequestSchema,
  notificationSettingsUpdateSettingsApiV1NotificationSettingsMutationResponseSchema,
} from '../../../../src/shared/api/kubb';
import {
  getNotificationSettingsScenario,
  updateNotificationSettingsScenario,
} from './settings.scenario';

const TEST_API_BASE_URL = 'http://localhost';

export const settingsHandlers = [
  http.get(`${TEST_API_BASE_URL}/api/v1/notification-settings/`, () => {
    const response = notificationSettingsListSettingsApiV1NotificationSettingsQueryResponseSchema.parse(
      getNotificationSettingsScenario(),
    );

    return HttpResponse.json(response);
  }),

  http.put(`${TEST_API_BASE_URL}/api/v1/notification-settings/`, async ({ request }) => {
    const payload = notificationSettingsUpdateSettingsApiV1NotificationSettingsMutationRequestSchema.parse(
      await request.json(),
    );
    const items = updateNotificationSettingsScenario(payload);
    const response = notificationSettingsUpdateSettingsApiV1NotificationSettingsMutationResponseSchema.parse({
      updated: payload.length,
      items,
    });

    return HttpResponse.json(response);
  }),
];
