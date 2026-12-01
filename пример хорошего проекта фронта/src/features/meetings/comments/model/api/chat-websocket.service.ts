import { CHAT_WS_PATH } from '../constants/chat.constants';
import { buildWsUrl } from '@/shared/api/ws/build-ws-url';
import { resolveWsBaseUrl } from '@/shared/api/ws/resolve-ws-base-url';

export const buildMeetingChatWsUrl = (meetingId: string, token: string) => {
  const encodedMeetingId = encodeURIComponent(meetingId);

  return buildWsUrl({
    baseUrl: resolveWsBaseUrl(),
    path: `${CHAT_WS_PATH}/${encodedMeetingId}/chat/`,
    accessToken: token,
  });
};
