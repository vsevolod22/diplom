import { useCallback, useEffect, useMemo, useRef } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useFormState, type FieldErrors } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { useCurrentUser } from '@/features/auth';
import { meetingDetailQueryOptions } from '@/features/meetings/core';
import {
  useMeetingCreateProjectDialog,
  useMeetingForm,
  useMeetingProjectField,
  useSubmitMeetingMutation,
  type CreateMeetingFormValues,
  type MeetingFormController,
  type MeetingProjectOption,
} from '@/features/meetings/form';
import { useProjectUsers } from '@/features/projects';
import { useDeferredReset } from '@/shared/hooks';
import { useMeetingUserRole } from '@/features/meetings/members';

import { useMeetingSettingsPrefill } from './use-meeting-settings-prefill';

interface MeetingBasicInfoBindings {
  control: MeetingFormController['control'];
  register: MeetingFormController['register'];
  errors: FieldErrors<CreateMeetingFormValues>;
  projects: MeetingProjectOption[];
  isProjectsLoading: boolean;
  onProjectSelect: (project?: MeetingProjectOption) => void;
  onCreateProject: () => void;
  readOnly?: boolean;
}

interface MeetingFormActionsBindings {
  onCancel: () => void;
  onPrimaryAction: () => void;
  primaryActionDisabled: boolean;
  primaryActionText: string;
  readOnly?: boolean;
  disabledReason?: string;
}

interface CreateProjectDialogBindings {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (project: { id: string; title: string }) => void;
}

interface UseMeetingSettingsDialogModelOptions {
  meetingId: string | null;
  open: boolean;
  onClose?: () => void;
}

interface UseMeetingSettingsPageModelResult {
  headingTitle: string;
  handleClose: () => void;
  meetingBasicInfoProps: MeetingBasicInfoBindings;
  meetingFormActionsProps: MeetingFormActionsBindings;
  submitErrorMessage?: string;
  createProjectDialogProps: CreateProjectDialogBindings;
  isProcessing: boolean;
  isMeetingLoading: boolean;
  isMeetingNotFound: boolean;
  canEdit: boolean;
  showProjectField: boolean;
}

type ProjectUserIdCandidate = {
  user_id?: unknown;
  id?: unknown;
  userId?: unknown;
};

const toComparableId = (rawValue: unknown): string | null => {
  if (typeof rawValue === 'string' && rawValue.trim()) {
    return rawValue;
  }

  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    return String(rawValue);
  }

  return null;
};

/**
 * Модель диалога настроек встречи.
 * Инкапсулирует загрузку данных, права, prefill, сохранение и состояние действий.
 */
export const useMeetingSettingsDialogModel = ({
  meetingId,
  open,
  onClose,
}: UseMeetingSettingsDialogModelOptions): UseMeetingSettingsPageModelResult => {
  const { t } = useTranslation('meetings');

  const { user } = useCurrentUser();
  const { hasElevatedAccess } = useMeetingUserRole(meetingId);
  const meetingForm = useMeetingForm();

  const { errors, isValid } = useFormState({ control: meetingForm.control });
  const meetingIdValue = meetingId ?? '';
  const meetingQuery = useQuery({
    ...meetingDetailQueryOptions(meetingIdValue),
    enabled: Boolean(meetingIdValue) && open,
  });
  const projectId = meetingQuery.data?.project_id ?? null;
  const currentUserId = user?.id ?? null;
  const {
    users: projectUsers = [],
    isLoading: isProjectUsersLoading,
    isError: isProjectUsersError,
  } = useProjectUsers(projectId ?? undefined, undefined, Boolean(projectId && open));
  const isProjectMember = useMemo(() => {
    if (!projectId || isProjectUsersLoading || isProjectUsersError || !currentUserId) {
      return true;
    }

    return projectUsers.some((member) => {
      const userCandidate = member as ProjectUserIdCandidate;
      const id = userCandidate.user_id ?? userCandidate.id ?? userCandidate.userId;
      return typeof id === 'string' && id === currentUserId;
    });
  }, [currentUserId, isProjectUsersError, isProjectUsersLoading, projectId, projectUsers]);
  const { projectOptions, isProjectsLoading, refetchProjects, handleProjectSelect } = useMeetingProjectField({
    form: meetingForm,
  });
  const { openCreateProjectDialog, closeCreateProjectDialog, createProjectDialogProps } =
    useMeetingCreateProjectDialog({
      form: meetingForm,
      refetchProjects,
    });
  const { scheduleReset, cancelScheduledReset, performImmediateReset } = useDeferredReset(() => {
    meetingForm.reset();
    closeCreateProjectDialog();
  });

  useMeetingSettingsPrefill({
    form: meetingForm,
    meetingId,
    meetingQuery,
    open,
  });

  const prevOpenRef = useRef<boolean | null>(null);
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (wasOpen && !open) {
      scheduleReset();
      const timeoutId = window.setTimeout(() => {
        performImmediateReset();
      }, 250);

      return () => {
        clearTimeout(timeoutId);
        cancelScheduledReset();
      };
    }
  }, [cancelScheduledReset, open, performImmediateReset, scheduleReset]);

  const handleClose = useCallback(() => {
    scheduleReset();
    onClose?.();
  }, [onClose, scheduleReset]);
  const handleSubmitSuccess = useCallback(() => {
    scheduleReset();
    onClose?.();
  }, [onClose, scheduleReset]);
  const { submitMeeting, isSubmitting, submitErrorMessage } = useSubmitMeetingMutation({
    participants: [],
    editingMeetingId: meetingId,
    onSuccess: handleSubmitSuccess,
  });
  const handleSubmit = useCallback(() => {
    void meetingForm.handleSubmit(async (formData: CreateMeetingFormValues) => {
      await submitMeeting(formData);
    })();
  }, [meetingForm.handleSubmit, submitMeeting]);

  const meetingFormActionsProps: MeetingFormActionsBindings = {
    onCancel: handleClose,
    onPrimaryAction: handleSubmit,
    primaryActionDisabled: !isValid || isSubmitting,
    primaryActionText: t('edit_review.save'),
  };

  const hasMeetingData = Boolean(meetingQuery.data);
  const isMeetingNotFound = open && (!meetingId || (!meetingQuery.isLoading && !hasMeetingData));
  const fallbackCreatorAccess = Boolean(
    currentUserId && toComparableId(meetingQuery.data?.creator_id) === toComparableId(currentUserId),
  );
  const hasElevatedSettingsAccess = hasElevatedAccess || fallbackCreatorAccess;

  return {
    headingTitle: t('view.settings.heading'),
    handleClose,
    meetingBasicInfoProps: {
      control: meetingForm.control,
      register: meetingForm.register,
      errors,
      projects: projectOptions,
      isProjectsLoading,
      onProjectSelect: handleProjectSelect,
      onCreateProject: openCreateProjectDialog,
    },
    meetingFormActionsProps,
    submitErrorMessage,
    createProjectDialogProps,
    isProcessing: isSubmitting,
    isMeetingLoading: meetingQuery.isLoading && open,
    isMeetingNotFound,
    canEdit: hasElevatedSettingsAccess,
    showProjectField: isProjectMember,
  };
};
