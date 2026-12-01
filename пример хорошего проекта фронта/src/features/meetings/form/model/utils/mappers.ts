import type { MeetingDTO } from '@/shared/api/kubb/types';

import type { MeetingFormValues } from '../form/create-meeting-form.control';

/** Округляет время до 30-минутного слота для инициализации create-сценария. */
const toRoundedTimeString = (date: Date): string => {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const normalizedMinutes = minutes < 30 ? 0 : 30;

  return `${hours.toString().padStart(2, '0')}:${normalizedMinutes.toString().padStart(2, '0')}`;
};

/** Возвращает строку времени в формате `HH:mm`. */
const toTimeString = (date: Date): string =>
  `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;

/** Перекладывает транспортную модель встречи в значения RHF-формы. */
export const mapMeetingToMeetingFormValues = (
  currentValues: MeetingFormValues,
  meeting: MeetingDTO,
): MeetingFormValues => {
  const nextValues: MeetingFormValues = {
    ...currentValues,
    title: meeting.title ?? '',
    projectId: meeting.project_id ?? '',
    projectTitle: meeting.project_title ?? '',
    tags: Array.isArray(meeting.tags)
      ? meeting.tags.filter((tag): tag is string => typeof tag === 'string')
      : [],
  };

  if (meeting.start_datetime) {
    const date = new Date(meeting.start_datetime);
    if (!Number.isNaN(date.getTime())) {
      nextValues.startDate = date;
      nextValues.startTime = toTimeString(date);
    }
  }

  return nextValues;
};

export interface MeetingLocationPrefillState {
  /** Дата старта встречи из соседнего сценария. */
  startDate?: Date;
  /** Предвыбранный проект. */
  projectId?: string | null;
  /** Предвыбранное название проекта. */
  projectTitle?: string | null;
}

/**
 * Накладывает create-prefill из маршрута на текущие значения формы.
 * Возвращает новые значения и флаг, требуется ли `reset`.
 */
export const applyMeetingLocationPrefill = (
  currentValues: MeetingFormValues,
  locationState?: MeetingLocationPrefillState | null,
): {
  nextValues: MeetingFormValues;
  shouldReset: boolean;
} => {
  if (
    !locationState ||
    !(locationState.startDate || locationState.projectId !== undefined || locationState.projectTitle !== undefined)
  ) {
    return {
      nextValues: currentValues,
      shouldReset: false,
    };
  }

  const nextValues = { ...currentValues };
  let shouldReset = false;

  if (locationState.startDate) {
    const date = new Date(locationState.startDate);
    if (!Number.isNaN(date.getTime())) {
      nextValues.startDate = date;
      nextValues.startTime = toRoundedTimeString(date);
      shouldReset = true;
    }
  }

  if (locationState.projectId !== undefined) {
    nextValues.projectId = locationState.projectId ?? '';
    shouldReset = true;
  }

  if (locationState.projectTitle !== undefined) {
    nextValues.projectTitle = locationState.projectTitle ?? '';
    shouldReset = true;
  }

  return {
    nextValues,
    shouldReset,
  };
};
