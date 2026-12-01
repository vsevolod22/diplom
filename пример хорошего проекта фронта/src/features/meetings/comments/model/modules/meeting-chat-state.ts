import { MEETING_CHAT_QUERY_KEY } from '../constants/chat.constants';
import type { ChatConnectionStatus } from '../types/chat.types';

export type MeetingChatQueryKey = ReturnType<typeof MEETING_CHAT_QUERY_KEY>;

export interface MeetingChatQueryKeys {
  queryKey: MeetingChatQueryKey;
  activeQueryKey: MeetingChatQueryKey;
}

export const resolveMeetingChatQueryKeys = (
  meetingId?: string | null,
  fallbackMeetingId = 'unknown',
): MeetingChatQueryKeys => {
  const fallbackQueryKey = MEETING_CHAT_QUERY_KEY(meetingId ?? fallbackMeetingId);
  return {
    queryKey: fallbackQueryKey,
    activeQueryKey: meetingId ? MEETING_CHAT_QUERY_KEY(meetingId) : fallbackQueryKey,
  };
};

export const isMeetingChatConnecting = (status: ChatConnectionStatus): boolean =>
  status === 'connecting' || status === 'reconnecting';

export const isMeetingChatInitialLoading = (
  status: ChatConnectionStatus,
  totalCount: number,
): boolean => (isMeetingChatConnecting(status) || status === 'idle') && totalCount === 0;
