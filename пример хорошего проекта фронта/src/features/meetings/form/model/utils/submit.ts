import type { MeetingCreateDTO, MeetingUpdateDTO } from '@/shared/api/kubb/types';
import { combineDateAndTimeToISO } from '@/shared/utils';

import type { CreateMeetingFormValues, MeetingFormValues } from '../form/create-meeting-form.control';
import { meetingCreateBoundarySchema, meetingUpdateBoundarySchema } from '../types/schema';

export interface MeetingFormParticipant {
  /** Идентификатор участника из таблицы участников формы. */
  id: string;
}

const MEETING_MEMBER_ID_PATTERN = /^[0-9a-fA-F-]{36}$/;

/**
 * Собирает и очищает список идентификаторов участников:
 * оставляет только корректные UUID и удаляет дубликаты.
 */
export const collectMeetingMemberIds = (participants: MeetingFormParticipant[]): string[] => {
  const memberIds = participants
    .map((participant) => participant.id)
    .filter((id) => typeof id === 'string' && MEETING_MEMBER_ID_PATTERN.test(id.trim()));

  return Array.from(new Set(memberIds));
};

/**
 * Строит базовую часть payload встречи, общую для create и update.
 */
export const buildMeetingBasePayload = (
  data: CreateMeetingFormValues,
): Pick<MeetingCreateDTO, 'title' | 'url' | 'start_datetime' | 'project_id' | 'project_title' | 'tags'> & {
  status: CreateMeetingFormValues['status'];
} => ({
  title: data.title,
  url: null,
  start_datetime: combineDateAndTimeToISO(data.startDate, data.startTime),
  project_id: data.projectId,
  project_title: data.projectTitle ?? null,
  status: data.status,
  tags: data.tags.length > 0 ? data.tags : null,
});

/**
 * Расширяет базовый payload полем `members`, которое зависит от таблицы участников.
 */
export const buildMeetingMutationPayload = (
  data: CreateMeetingFormValues,
  participants: MeetingFormParticipant[],
): MeetingCreateDTO & { status: CreateMeetingFormValues['status'] } => {
  const uniqueMemberIds = collectMeetingMemberIds(participants);

  return {
    ...buildMeetingBasePayload(data),
    members: uniqueMemberIds.length > 0 ? uniqueMemberIds : null,
  };
};

/**
 * Парсит create-payload через boundary-схему на основе Kubb contract.
 */
export const parseCreateMeetingPayload = (
  data: CreateMeetingFormValues,
  participants: MeetingFormParticipant[],
): MeetingCreateDTO & { status: MeetingFormValues['status'] } =>
  meetingCreateBoundarySchema.parse(buildMeetingMutationPayload(data, participants)) as MeetingCreateDTO & {
    status: MeetingFormValues['status'];
  };

/**
 * Парсит update-payload через boundary-схему на основе Kubb contract.
 */
export const parseUpdateMeetingPayload = (
  data: CreateMeetingFormValues,
  participants: MeetingFormParticipant[],
): MeetingUpdateDTO & { status: MeetingFormValues['status'] } =>
  meetingUpdateBoundarySchema.parse(buildMeetingMutationPayload(data, participants)) as MeetingUpdateDTO & {
    status: MeetingFormValues['status'];
  };

/**
 * Парсит update-payload без изменения участников (используется в отдельных ветках сценария).
 */
export const parseMeetingBaseUpdatePayload = (
  data: CreateMeetingFormValues,
): MeetingUpdateDTO & { status: MeetingFormValues['status'] } =>
  meetingUpdateBoundarySchema.parse(buildMeetingBasePayload(data)) as MeetingUpdateDTO & {
    status: MeetingFormValues['status'];
  };
