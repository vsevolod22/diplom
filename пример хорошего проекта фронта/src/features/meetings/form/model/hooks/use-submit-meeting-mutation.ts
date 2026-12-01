import { useCallback } from 'react';

import {
  useCreateMeeting,
  useUpdateMeeting,
} from '@/features/meetings/core';
import type { MeetingDTO } from '@/shared/api/kubb/types';

import type { CreateMeetingFormValues } from '../form/create-meeting-form.control';
import type { MeetingFormParticipant } from '../utils/submit';
import {
  parseCreateMeetingPayload,
  parseUpdateMeetingPayload,
} from '../utils/submit';

const MISSING_MEETING_ID_ERROR = 'Не удалось получить ID встречи после сохранения.';

type SubmitMeetingBaseOptions = {
  skipOnSuccess?: boolean;
};

type SubmitMeetingFollowUpContext = {
  isNewMeeting: boolean;
};

export type SubmitMeetingOptions<TFollowUpOptions extends object = {}> =
  SubmitMeetingBaseOptions & TFollowUpOptions;

interface SubmitMeetingFollowUp<TFollowUpOptions extends object> {
  execute: (meetingId: string, options: TFollowUpOptions) => Promise<void>;
  rollback?: (
    meetingId: string,
    options: TFollowUpOptions,
    context: SubmitMeetingFollowUpContext,
  ) => Promise<void>;
  isPending?: boolean;
  errorMessage?: string;
}

interface UseSubmitMeetingMutationOptions<TFollowUpOptions extends object = {}> {
  participants: MeetingFormParticipant[];
  editingMeetingId: string | null;
  onSuccess?: (meetingId: string) => void;
  followUp?: SubmitMeetingFollowUp<TFollowUpOptions>;
}

export const useSubmitMeetingMutation = <TFollowUpOptions extends object = {}>({
  participants,
  editingMeetingId,
  onSuccess,
  followUp,
}: UseSubmitMeetingMutationOptions<TFollowUpOptions>) => {
  const {
    createMeetingAsync,
    isPending: isCreatePending,
    errorMessage: createErrorMessage,
  } = useCreateMeeting();

  const {
    updateMeetingAsync,
    isPending: isUpdatePending,
    errorMessage: updateErrorMessage,
  } = useUpdateMeeting();

  const isSubmitting = (editingMeetingId ? isUpdatePending : isCreatePending) || (followUp?.isPending ?? false);
  const submitErrorMessage = followUp?.errorMessage ?? (editingMeetingId ? updateErrorMessage : createErrorMessage);

  const submitMeeting = useCallback(
    async (data: CreateMeetingFormValues, options?: SubmitMeetingOptions<TFollowUpOptions>) => {
      const { skipOnSuccess, ...followUpOptions } = (options ?? {}) as SubmitMeetingOptions<TFollowUpOptions>;

      let meetingId = editingMeetingId;
      const isNewMeeting = !meetingId;

      if (meetingId) {
        const updated = (await updateMeetingAsync(
          meetingId,
          parseUpdateMeetingPayload(data, participants),
        )) as MeetingDTO | undefined;
        meetingId = updated?.id ?? meetingId;
      } else {
        const created = (await createMeetingAsync(parseCreateMeetingPayload(data, participants))) as
          | MeetingDTO
          | undefined;
        meetingId = created?.id ?? null;
      }

      if (!meetingId) {
        throw new Error(MISSING_MEETING_ID_ERROR);
      }

      if (followUp?.execute) {
        try {
          await followUp.execute(meetingId, followUpOptions as TFollowUpOptions);
        } catch (error) {
          if (followUp.rollback) {
            await followUp.rollback(meetingId, followUpOptions as TFollowUpOptions, { isNewMeeting }).catch(
              () => undefined,
            );
          }

          throw error;
        }
      }

      if (!skipOnSuccess) {
        onSuccess?.(meetingId);
      }

      return meetingId;
    },
    [createMeetingAsync, editingMeetingId, followUp, onSuccess, participants, updateMeetingAsync],
  );

  return {
    submitMeeting,
    isSubmitting,
    submitErrorMessage,
  };
};
