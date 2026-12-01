import { useEffect, useRef, type RefObject } from 'react';

import type { UseQueryResult } from '@tanstack/react-query';

import type { MeetingDTO } from '@/shared/api/kubb/types';
import {
  applyMeetingLocationPrefill,
  mapMeetingToMeetingFormValues,
  type MeetingFormController,
  type MeetingLocationPrefillState,
} from '@/features/meetings/form';

type MeetingEditorPrefillQuery = Pick<UseQueryResult<MeetingDTO>, 'data'>;
type MeetingEditorLocationState = MeetingLocationPrefillState & {
  meetingId?: string | null;
};

interface MeetingEditorPrefillOptions {
  form: MeetingFormController;
  editingMeetingId: string | null;
  meetingQuery: MeetingEditorPrefillQuery;
  locationState?: MeetingEditorLocationState | null;
  onResetParticipants: () => void;
  draftMeetingIdRef: RefObject<string | null>;
  prefillKey?: unknown;
}

/**
 * Выполняет prefill editor-сценария из двух источников:
 * route state для create и query-снимка для edit/continue flow.
 */
export const useMeetingEditorPrefill = ({
  form,
  editingMeetingId,
  meetingQuery,
  locationState,
  onResetParticipants,
  draftMeetingIdRef,
  prefillKey,
}: MeetingEditorPrefillOptions) => {
  const { getValues, reset } = form;
  const entityPrefillKeyRef = useRef<unknown>(null);
  const activeEntityPrefillKey = prefillKey !== undefined ? prefillKey : editingMeetingId;

  useEffect(() => {
    if (editingMeetingId) {
      return;
    }

    const { nextValues, shouldReset } = applyMeetingLocationPrefill(getValues(), locationState);
    if (shouldReset) {
      reset(nextValues, { keepDirtyValues: true });
    }
  }, [editingMeetingId, getValues, locationState, reset]);

  useEffect(() => {
    if (!activeEntityPrefillKey) {
      entityPrefillKeyRef.current = null;
    }
  }, [activeEntityPrefillKey]);

  useEffect(() => {
    if (!editingMeetingId || !meetingQuery.data) {
      return;
    }

    if (!activeEntityPrefillKey || entityPrefillKeyRef.current === activeEntityPrefillKey) {
      return;
    }

    reset(mapMeetingToMeetingFormValues(getValues(), meetingQuery.data), {
      keepDirtyValues: true,
    });
    onResetParticipants();
    entityPrefillKeyRef.current = activeEntityPrefillKey;
  }, [activeEntityPrefillKey, editingMeetingId, getValues, meetingQuery.data, onResetParticipants, reset]);

  useEffect(() => {
    if (!editingMeetingId) {
      return;
    }

    const meeting = meetingQuery.data;
    if (!meeting?.id || meeting.id !== editingMeetingId) {
      return;
    }

    const tags = Array.isArray(meeting.tags) ? meeting.tags : [];
    if (tags.includes('draft') && locationState?.meetingId === meeting.id) {
      draftMeetingIdRef.current = meeting.id;
    } else if (!tags.includes('draft') && draftMeetingIdRef.current === meeting.id) {
      draftMeetingIdRef.current = null;
    }
  }, [draftMeetingIdRef, editingMeetingId, locationState?.meetingId, meetingQuery.data]);
};
