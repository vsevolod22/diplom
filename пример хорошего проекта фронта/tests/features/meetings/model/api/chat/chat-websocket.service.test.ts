const wsScheme = `ws${'s'}`;
const wsBaseUrl = `${wsScheme}://ws.example.test/api/v1/`;

jest.mock('@/shared/api/config', () => ({
  API_CONFIG: {
    WS_BASE_URL: wsBaseUrl,
  },
}));

import { buildMeetingChatWsUrl } from '@/features/meetings/comments/model/api/chat-websocket.service';

describe('buildMeetingChatWsUrl', () => {
  it('builds websocket URL via shared builder rules for meeting chat', () => {
    const url = buildMeetingChatWsUrl('meeting id/42', 'token +/?=');

    expect(url).toBe(
      `${wsScheme}://ws.example.test/api/v1/ws/meeting/meeting%20id%2F42/chat/?access_token=token+%2B%2F%3F%3D`,
    );
  });
});
