import type { AllRoles } from '@/shared/api/kubb/types';
import { useMemo } from 'react';
import { resolveMeetingGlobalElevatedAccess } from '../modules/meeting-participants-state';
import { useMeetingParticipants } from './use-meeting-participants';

export const useMeetingUserRole = (meetingId?: string | null) => {
  const { currentParticipant, error, isError, isLoading } = useMeetingParticipants(meetingId);
  const role = useMemo(
    () =>
      (currentParticipant?.roleKey ?? currentParticipant?.role ?? null) as
        | AllRoles
        | null,
    [currentParticipant?.role, currentParticipant?.roleKey],
  );
  const isCreator = currentParticipant?.isCreator === true;
  const hasElevatedAccess = resolveMeetingGlobalElevatedAccess({
    meetingScopedHasElevatedAccess: false,
    meetingScopedIsCreator: isCreator,
    meetingScopedRole: role,
    userRole: null,
  });

  return {
    role,
    isCreator,
    hasElevatedAccess,
    meetingId: meetingId ?? null,
    isLoading,
    isError,
    error,
  };
};
