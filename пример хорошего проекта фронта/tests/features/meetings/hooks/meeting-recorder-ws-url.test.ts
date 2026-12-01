const wsScheme = `ws${'s'}`;
const wsBaseUrl = `${wsScheme}://ws.example.test/api/v1/`;

jest.mock('@/shared/api/config', () => ({
  API_CONFIG: {
    WS_BASE_URL: wsBaseUrl,
  },
}));

import { API_CONFIG } from '@/shared/api/config';
import { buildMeetingRecorderWsUrl } from '@/features/meetings/media/model/modules/meeting-recorder-ws-url';

describe('buildMeetingRecorderWsUrl', () => {
  beforeEach(() => {
    (API_CONFIG as { WS_BASE_URL?: string }).WS_BASE_URL = wsBaseUrl;
  });

  it('builds recorder URL via shared WS builder rules', () => {
    const url = buildMeetingRecorderWsUrl('meeting id/42', 'token +/?=');

    expect(url).toBe(
      `${wsScheme}://ws.example.test/api/v1/ws/meeting/meeting%20id%2F42/record/?access_token=token+%2B%2F%3F%3D`,
    );
  });

  it('throws when WS base URL is not configured', () => {
    (API_CONFIG as { WS_BASE_URL?: string }).WS_BASE_URL = undefined;

    expect(() => buildMeetingRecorderWsUrl('meeting-42', 'token')).toThrow('WS_BASE_URL is not configured');
  });
});
