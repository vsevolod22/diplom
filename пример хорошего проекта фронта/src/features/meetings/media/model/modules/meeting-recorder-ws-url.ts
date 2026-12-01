import { buildWsUrl } from '@/shared/api/ws/build-ws-url';
import { resolveWsBaseUrl } from '@/shared/api/ws/resolve-ws-base-url';

const MEETING_RECORDER_WS_BASE_PATH = '/ws/meeting';

export const buildMeetingRecorderWsUrl = (meetingId: string, accessToken?: string | null): string => {
  const encodedMeetingId = encodeURIComponent(meetingId);

  return buildWsUrl({
    baseUrl: resolveWsBaseUrl(),
    path: `${MEETING_RECORDER_WS_BASE_PATH}/${encodedMeetingId}/record/`,
    accessToken: accessToken ?? undefined,
  });
};
