import type { RefObject } from 'react';

import type { MeetingFormController } from '@/features/meetings';
import type { MeetingDTO } from '@/shared/api/kubb/types';

export interface MeetingPrefillLocationState {
  startDate?: Date;
  meetingId?: string | null;
  projectId?: string | null;
  projectTitle?: string | null;
}

interface ApplyMeetingLocationPrefillOptions {
  editingMeetingId: string | null;
  locationState?: MeetingPrefillLocationState | null;
  setValue: MeetingFormController['setValue'];
}

interface ApplyMeetingEntityPrefillOptions {
  editingMeetingId: string | null;
  meeting?: MeetingDTO;
  setValue: MeetingFormController['setValue'];
  onResetParticipants: () => void;
}

interface SyncDraftMeetingIdRefOptions {
  editingMeetingId: string | null;
  meeting?: MeetingDTO;
  draftMeetingIdRef: RefObject<string | null>;
  locationMeetingId?: string | null;
}

const toTimeString = (hours: number, minutes: number): string =>
  `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;

export const toRoundedHalfHourTime = (date: Date): string => {
  const normalizedMinutes = date.getMinutes() < 30 ? 0 : 30;
  return toTimeString(date.getHours(), normalizedMinutes);
};

export const toClockTime = (date: Date): string => toTimeString(date.getHours(), date.getMinutes());

export const applyMeetingLocationPrefill = ({
  editingMeetingId,
  locationState,
  setValue,
}: ApplyMeetingLocationPrefillOptions): void => {
  if (editingMeetingId) {
    return;
  }

  if (locationState?.startDate) {
    const date = new Date(locationState.startDate);
    setValue('startDate', date);
    setValue('startTime', toRoundedHalfHourTime(date));
  }

  if (locationState?.projectId !== undefined) {
    setValue('projectId', locationState.projectId ?? '');
  }

  if (locationState?.projectTitle !== undefined) {
    setValue('projectTitle', locationState.projectTitle ?? '');
  }
};

export const applyMeetingEntityPrefill = ({
  editingMeetingId,
  meeting,
  setValue,
  onResetParticipants,
}: ApplyMeetingEntityPrefillOptions): void => {
  if (!editingMeetingId || !meeting) {
    return;
  }

  setValue('title', meeting.title ?? '');
  setValue('projectId', meeting.project_id ?? '');
  setValue('projectTitle', meeting.project_title ?? '');

  if (meeting.start_datetime) {
    const date = new Date(meeting.start_datetime);

    if (!Number.isNaN(date.getTime())) {
      setValue('startDate', date);
      setValue('startTime', toClockTime(date));
    }
  }

  if (Array.isArray(meeting.tags)) {
    const normalizedTags = meeting.tags.filter((tag): tag is string => typeof tag === 'string');
    setValue('tags', normalizedTags);
  } else {
    setValue('tags', []);
  }

  onResetParticipants();
};

export const syncDraftMeetingIdRef = ({
  editingMeetingId,
  meeting,
  draftMeetingIdRef,
  locationMeetingId,
}: SyncDraftMeetingIdRefOptions): void => {
  if (!editingMeetingId || !meeting?.id || meeting.id !== editingMeetingId) {
    return;
  }

  const tags = Array.isArray(meeting.tags) ? meeting.tags : [];
  if (tags.includes('draft') && locationMeetingId === meeting.id) {
    draftMeetingIdRef.current = meeting.id;
    return;
  }

  if (!tags.includes('draft') && draftMeetingIdRef.current === meeting.id) {
    draftMeetingIdRef.current = null;
  }
};
