import { createContext, useContext, useMemo, type ReactNode } from 'react';

import type {
  MeetingFormController,
  UseMeetingCreateProjectDialogResult,
  UseMeetingProjectFieldResult,
} from '@/features/meetings/form';
import { useMeetingCreateProjectDialog, useMeetingProjectField } from '@/features/meetings/form';
import { useParticipantsManager, type UseParticipantsManagerResult } from '@/features/participants';

import {
  useMeetingParticipantSources,
  type UseMeetingParticipantSourcesResult,
} from '../hooks/use-meeting-participant-sources';

interface MeetingEditorProviderProps {
  /** RHF-контроллер формы встречи. */
  form: MeetingFormController;
  /** Имя-заглушка для подсказок участников без ФИО. */
  fallbackParticipantName: string;
  /** Содержимое редактора встречи. */
  children: ReactNode;
}

interface MeetingEditorContextValue {
  /** Состояние и действия, связанные с выбранным проектом встречи. */
  project: UseMeetingProjectFieldResult;
  /** Состояние и действия диалога создания проекта. */
  createProjectDialog: UseMeetingCreateProjectDialogResult;
  /** Состояние и действия списка участников встречи. */
  participants: UseParticipantsManagerResult;
  /** Источники данных участников и загрузочные флаги. */
  participantSources: UseMeetingParticipantSourcesResult;
}

const MeetingEditorContext = createContext<MeetingEditorContextValue | null>(null);

/**
 * Поднимает общие editor-сущности для сценариев create и upload:
 * проект, диалог создания проекта и управление участниками.
 */
export const MeetingEditorProvider = ({
  form,
  fallbackParticipantName,
  children,
}: MeetingEditorProviderProps) => {
  const project = useMeetingProjectField({ form });

  const createProjectDialog = useMeetingCreateProjectDialog({
    form,
    refetchProjects: project.refetchProjects,
  });

  const participantSources = useMeetingParticipantSources({
    selectedProjectId: project.selectedProjectId,
    selectedProject: project.selectedProject,
    fallbackParticipantName,
  });

  const participants = useParticipantsManager({
    selectedProjectId: project.selectedProjectId,
    projectMembers: participantSources.projectMembers,
    externalSuggestions: participantSources.suggestionPool,
    externalSuggestionSources: participantSources.suggestionSourcesById,
  });

  const value = useMemo<MeetingEditorContextValue>(
    () => ({
      project,
      createProjectDialog,
      participants,
      participantSources,
    }),
    [createProjectDialog, participantSources, participants, project],
  );

  return <MeetingEditorContext.Provider value={value}>{children}</MeetingEditorContext.Provider>;
};

const useMeetingEditorContext = (): MeetingEditorContextValue => {
  const context = useContext(MeetingEditorContext);

  if (!context) {
    // Хук нельзя использовать вне provider, иначе сценарий теряет связанные editor-сущности.
    throw new Error('useMeetingEditorContext must be used within MeetingEditorProvider.');
  }

  return context;
};

/** Возвращает состояние и действия, связанные с выбранным проектом встречи. */
export const useMeetingEditorProject = () => useMeetingEditorContext().project;

/** Возвращает состояние и действия диалога создания проекта. */
export const useMeetingEditorCreateProjectDialog = () => useMeetingEditorContext().createProjectDialog;

/** Возвращает состояние списка участников и действия над ним. */
export const useMeetingEditorParticipants = () => useMeetingEditorContext().participants;

/** Возвращает загрузочные флаги и метаданные источников участников. */
export const useMeetingEditorParticipantSources = () => useMeetingEditorContext().participantSources;
