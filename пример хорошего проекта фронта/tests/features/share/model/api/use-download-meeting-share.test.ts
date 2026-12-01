import { beforeEach, describe, expect, jest, test } from '@jest/globals';

const getAccessTokenMock = jest.fn((): string | null => null);
const setStateMock = jest.fn((_: boolean) => undefined);

jest.mock('@/shared/api/request-client', () => ({
  getAuthMiddlewareAccessToken: () => getAccessTokenMock(),
}));

jest.mock('@/shared/api/config', () => ({
  API_CONFIG: {
    API_BASE_URL: 'https://api.example.com',
  },
}));

jest.mock('react', () => ({
  useState: (initialValue: boolean) => [initialValue, setStateMock] as const,
  useCallback: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
}));

import { useDownloadMeetingShare } from '../../../../../src/features/share/model/api/use-download-meeting-share';

describe('useDownloadMeetingShare', () => {
  beforeEach(() => {
    getAccessTokenMock.mockReset();
    setStateMock.mockReset();
    jest.restoreAllMocks();
  });

  test('reads access token via shared auth boundary on every call', async () => {
    getAccessTokenMock.mockReturnValueOnce('token-1').mockReturnValueOnce('token-2');

    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      return new Response('download failed', { status: 500 });
    });

    const { downloadMeetingShare } = useDownloadMeetingShare();

    await expect(
      downloadMeetingShare({
        meetingId: 'meeting-1',
        fileType: 'summary',
        format: 'pdf',
        meetingTitle: 'Planning',
      }),
    ).rejects.toThrow('download failed');

    await expect(
      downloadMeetingShare({
        meetingId: 'meeting-2',
        fileType: 'summary',
        format: 'pdf',
        meetingTitle: 'Planning',
      }),
    ).rejects.toThrow('download failed');

    const [, firstInit] = fetchSpy.mock.calls[0] as [string, RequestInit];
    const [, secondInit] = fetchSpy.mock.calls[1] as [string, RequestInit];

    const firstHeaders = new Headers(firstInit.headers);
    const secondHeaders = new Headers(secondInit.headers);

    expect(firstHeaders.get('Authorization')).toBe('Bearer token-1');
    expect(secondHeaders.get('Authorization')).toBe('Bearer token-2');
    expect(firstHeaders.get('Accept')).toBe('application/octet-stream');
    expect(secondHeaders.get('Accept')).toBe('application/octet-stream');
  });

  test('omits Authorization header when token is absent', async () => {
    getAccessTokenMock.mockReturnValue(null);

    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      return new Response('download failed', { status: 500 });
    });

    const { downloadMeetingShare } = useDownloadMeetingShare();

    await expect(
      downloadMeetingShare({
        meetingId: 'meeting-3',
        fileType: 'todo',
        format: 'txt',
        meetingTitle: 'Retro',
      }),
    ).rejects.toThrow('download failed');

    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);

    expect(headers.get('Authorization')).toBeNull();
    expect(headers.get('Accept')).toBe('application/octet-stream');
  });
});
