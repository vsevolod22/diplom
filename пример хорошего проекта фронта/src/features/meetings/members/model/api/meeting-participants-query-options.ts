import { queryOptions } from '@tanstack/react-query';
import { meetingMembersGetListMeetingUserApiV1MeetingUserMeetingIdQueryOptions } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';

type MeetingParticipantsConfig = Parameters<
  typeof meetingMembersGetListMeetingUserApiV1MeetingUserMeetingIdQueryOptions
>[1];

interface MeetingParticipantsQueryOptionsParams {
  meetingId?: string | null;
  search?: string | null;
}

export const meetingParticipantsQueryOptions = (
  { meetingId, search }: MeetingParticipantsQueryOptionsParams,
  config: MeetingParticipantsConfig = kubbAuthClientConfig,
) => {
  const normalizedMeetingId = meetingId ?? '';
  const normalizedSearch = typeof search === 'string' && search.trim() ? search.trim() : undefined;

  return queryOptions({
    ...meetingMembersGetListMeetingUserApiV1MeetingUserMeetingIdQueryOptions(
      {
        meeting_id: normalizedMeetingId,
        params: normalizedSearch ? { q: normalizedSearch } : undefined,
      },
      config,
    ),
    staleTime: 1000 * 60,
    select: (response) => (Array.isArray(response.data) ? response.data : []),
  });
};
