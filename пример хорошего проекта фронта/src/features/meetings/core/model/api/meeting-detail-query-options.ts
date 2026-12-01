import { queryOptions } from '@tanstack/react-query';
import { meetingsGetOneMeetingApiV1MeetingMeetingIdQueryOptions } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';

type MeetingDetailConfig = Parameters<typeof meetingsGetOneMeetingApiV1MeetingMeetingIdQueryOptions>[1];

export const meetingDetailQueryOptions = (
  meetingId?: string | null,
  config: MeetingDetailConfig = kubbAuthClientConfig,
) => {
  const normalizedMeetingId = meetingId ?? '';

  return queryOptions({
    ...meetingsGetOneMeetingApiV1MeetingMeetingIdQueryOptions(
      {
        meeting_id: normalizedMeetingId,
      },
      config,
    ),
    select: (response) => response.data,
  });
};
