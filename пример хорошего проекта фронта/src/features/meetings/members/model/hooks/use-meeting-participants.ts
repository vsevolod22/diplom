import { useCurrentUser } from '@/features/auth';
import type { Participant } from '@/features/participants';
import type { MeetingMemberDTO } from '@/shared/api/kubb/types';
import { useMeetingMembersGetListMeetingUserApiV1MeetingUserMeetingId } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { useMemo } from 'react';
import { mapApiParticipant } from '../mappers/meeting-participants-mappers';

export const useMeetingParticipants = (meetingId?: string | null, enabled = true) => {
  const { user, isLoading: isCurrentUserLoading } = useCurrentUser();
  const currentUserId = user?.id ?? null;
  const meetingIdValue = meetingId ?? '';
  const participantsQuery = useMeetingMembersGetListMeetingUserApiV1MeetingUserMeetingId<MeetingMemberDTO[]>(
    {
      meeting_id: meetingIdValue,
    },
    {
      client: kubbAuthClientConfig,
      query: {
        enabled: Boolean(meetingIdValue && enabled),
        select: (response): MeetingMemberDTO[] => response.data,
      },
    },
  );

  const participants = useMemo(() => {
    const rawParticipants = participantsQuery.data ?? [];

    return rawParticipants
      .map((participant, index) => mapApiParticipant(participant, index))
      .filter((participant): participant is Participant => Boolean(participant));
  }, [participantsQuery.data]);

  const currentParticipant = useMemo(() => {
    if (!currentUserId) {
      return null;
    }

    return participants.find((participant) => participant.id === currentUserId) ?? null;
  }, [currentUserId, participants]);

  return {
    currentUser: user ?? null,
    currentUserId,
    participants,
    currentParticipant,
    isLoading: isCurrentUserLoading || participantsQuery.isLoading,
    isError: participantsQuery.isError,
    error: participantsQuery.error,
  };
};
