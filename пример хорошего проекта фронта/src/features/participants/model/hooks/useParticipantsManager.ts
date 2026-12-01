import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';

import {
  addParticipantToList,
  buildProjectMemberById,
  filterParticipantSuggestions,
  mergeParticipantSuggestions,
  removeParticipantFromList,
  resolveParticipantsProjectSync,
} from '../utils/participants';
import type { Participant, ParticipantMember, ParticipantSuggestion } from '../types';
import { buildSuggestionsFromMembers } from '../utils/participants';

interface UseParticipantsManagerOptions {
  selectedProjectId: string | null;
  projectMembers: ParticipantMember[];
  externalSuggestions?: ParticipantSuggestion[];
  externalSuggestionSources?: Map<string, ParticipantMember>;
}

export interface UseParticipantsManagerResult {
  participants: Participant[];
  hasManualChanges: boolean;
  handleSearchParticipants: (query: string) => ParticipantSuggestion[];
  handleAddParticipant: (candidate: ParticipantSuggestion) => void;
  handleRemoveParticipant: (id: string) => void;
  resetParticipants: () => void;
}

interface ParticipantsManagerState {
  participants: Participant[];
  hasManualChanges: boolean;
}

type ParticipantsManagerAction =
  | {
      type: 'project_changed';
    }
  | {
      type: 'project_synced';
      participants: Participant[];
    }
  | {
      type: 'participants_transitioned';
      nextParticipants: Participant[];
      changed: boolean;
    }
  | {
      type: 'reset';
    };

const INITIAL_STATE: ParticipantsManagerState = {
  participants: [],
  hasManualChanges: false,
};

const participantsManagerReducer = (
  state: ParticipantsManagerState,
  action: ParticipantsManagerAction,
): ParticipantsManagerState => {
  if (action.type === 'project_changed') {
    return INITIAL_STATE;
  }

  if (action.type === 'project_synced') {
    return {
      ...state,
      participants: action.participants,
    };
  }

  if (action.type === 'participants_transitioned') {
    return {
      participants: action.nextParticipants,
      hasManualChanges: state.hasManualChanges || action.changed,
    };
  }

  return INITIAL_STATE;
};

/**
 * Управляет списком участников встречи на основе выбранного проекта и ручных изменений пользователя.
 * @param selectedProjectId ID проекта для автозаполнения и фильтрации подсказок.
 * @param projectMembers Список участников проекта для построения подписей и поиска.
 * @returns Текущий список участников, конфиг колонок и хендлеры поиска/изменения/сброса.
 */
export const useParticipantsManager = ({
  selectedProjectId,
  projectMembers,
  externalSuggestions,
  externalSuggestionSources,
}: UseParticipantsManagerOptions): UseParticipantsManagerResult => {
  const [{ participants, hasManualChanges }, dispatch] = useReducer(
    participantsManagerReducer,
    INITIAL_STATE,
  );
  // Помнит предыдущий projectId, чтобы сбрасывать данные только при смене проекта.
  const previousProjectIdRef = useRef<string | null>(null);

  // Кеширует подсказки участников на основе членов проекта.
  const projectSuggestions = useMemo(() => buildSuggestionsFromMembers(projectMembers), [projectMembers]);

  // Кеширует доступ к членам проекта по id.
  const projectMemberById = useMemo(() => buildProjectMemberById(projectMembers), [projectMembers]);

  // Объединяет проектные и внешние подсказки в единый источник поиска.
  const combinedSuggestions = useMemo(() => {
    return mergeParticipantSuggestions({
      primary: projectSuggestions,
      secondary: externalSuggestions,
    });
  }, [externalSuggestions, projectSuggestions]);

  // При смене проекта сбрасывает участников и флаг ручных изменений.
  useEffect(() => {
    const previousId = previousProjectIdRef.current;
    if (previousId === selectedProjectId) {
      return;
    }
    previousProjectIdRef.current = selectedProjectId;
    dispatch({ type: 'project_changed' });
  }, [selectedProjectId]);

  // Подставляет участников проекта автоматически, пока пользователь сам не правил список.
  useEffect(() => {
    const nextParticipants = resolveParticipantsProjectSync({
      selectedProjectId,
      projectMembers,
      hasManualChanges,
      participants,
    });
    if (nextParticipants) {
      dispatch({
        type: 'project_synced',
        participants: nextParticipants,
      });
    }
  }, [hasManualChanges, participants, projectMembers, selectedProjectId]);

  // Выполняет поиск участников среди членов проекта и общих подсказок, исключая уже добавленных.
  const handleSearchParticipants = useCallback(
    (query: string) => {
      return filterParticipantSuggestions({
        suggestions: combinedSuggestions,
        query,
      });
    },
    [combinedSuggestions],
  );

  // Добавляет участника из подсказок или создаёт запись по умолчанию.
  const handleAddParticipant = useCallback(
    (candidate: ParticipantSuggestion) => {
      const transition = addParticipantToList({
        participants,
        candidate,
        projectMemberById,
        externalSuggestionSources,
      });

      dispatch({
        type: 'participants_transitioned',
        ...transition,
      });
    },
    [externalSuggestionSources, participants, projectMemberById],
  );

  // Удаляет участника и фиксирует ручную правку.
  const handleRemoveParticipant = useCallback((id: string) => {
    const transition = removeParticipantFromList({
      participants,
      participantId: id,
    });

    dispatch({
      type: 'participants_transitioned',
      ...transition,
    });
  }, [participants]);

  // Полностью очищает участников через инициализацию.
  const resetParticipants = useCallback(() => {
    dispatch({ type: 'reset' });
  }, []);

  return {
    participants,
    hasManualChanges,
    handleSearchParticipants,
    handleAddParticipant,
    handleRemoveParticipant,
    resetParticipants,
  };
};
