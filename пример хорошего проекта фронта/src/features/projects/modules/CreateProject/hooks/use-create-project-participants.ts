import { useListCompanyUsers } from '@/features/company';
import {
  type Participant,
  type ParticipantSuggestion,
  type ParticipantsColumnsConfig,
} from '@/features/participants';
import { getUserRoleLabel } from '@/shared/utils/roles';
import { useCallback, useMemo, useState } from 'react';
import {
  appendParticipantIfMissing,
  mapSuggestionToParticipant,
} from '../../../model/utils/create-project-participant';
import { buildParticipantSuggestions } from '../../../model/utils/project-members';

interface UseCreateProjectParticipantsParams {
  companyId: string | null;
  fallbackName: string;
  t: (key: string, options?: Record<string, unknown>) => string;
}

export const useCreateProjectParticipants = ({
  companyId,
  fallbackName,
  t,
}: UseCreateProjectParticipantsParams) => {
  const [participants, setParticipants] = useState<Participant[]>([]);
  const { users, isLoading: isLoadingUsers } = useListCompanyUsers(companyId);

  const columnsConfig: ParticipantsColumnsConfig = useMemo(
    () => ({
      position: { label: t('participants:columns.position') },
      role: { label: t('participants:columns.role') },
    }),
    [t],
  );

  const { suggestionPool, suggestionSourcesById } = useMemo(() => {
    return buildParticipantSuggestions(users, fallbackName);
  }, [fallbackName, users]);

  const handleSearchParticipants = useCallback(() => suggestionPool, [suggestionPool]);

  const handleAddParticipant = useCallback(
    (candidate: ParticipantSuggestion) => {
      setParticipants((prev) => {
        return appendParticipantIfMissing(
          prev,
          mapSuggestionToParticipant(candidate, suggestionSourcesById, getUserRoleLabel),
        );
      });
    },
    [suggestionSourcesById],
  );

  const handleRemoveParticipant = useCallback((id: string) => {
    setParticipants((prev) => prev.filter((participant) => participant.id !== id));
  }, []);

  const resetParticipants = useCallback(() => {
    setParticipants([]);
  }, []);

  return {
    participants,
    columnsConfig,
    isLoadingUsers,
    handleSearchParticipants,
    handleAddParticipant,
    handleRemoveParticipant,
    resetParticipants,
  };
};
