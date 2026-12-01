const wsScheme = `ws${'s'}`;
const wsBaseUrl = `${wsScheme}://ws.example.test/api/v1/`;

jest.mock('@/shared/api/config', () => ({
  API_CONFIG: {
    WS_BASE_URL: wsBaseUrl,
  },
}));

import { buildNotificationsWsUrl } from '@/features/notifications/model/notifications-websocket.service';

describe('buildNotificationsWsUrl', () => {
  it('builds notifications URL via shared WS builder rules', () => {
    const url = buildNotificationsWsUrl('token +/?=');

    expect(url).toBe(
      `${wsScheme}://ws.example.test/api/v1/ws/notifications/?access_token=token+%2B%2F%3F%3D`,
    );
  });
});
