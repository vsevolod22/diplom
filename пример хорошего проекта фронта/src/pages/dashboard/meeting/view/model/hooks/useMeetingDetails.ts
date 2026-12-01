import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { normalizeMeetingAccess } from '@/features/meetings';
import { useMeetingsGetOneMeetingApiV1MeetingMeetingId } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import { parseApiError } from '@/shared/api/parse-api-error';
import { buildMeetingRecordingPlaceholder } from '../constants';
import {
  buildRecording,
  extractPlatform,
  formatDateTime,
  formatDurationFromSeconds,
  mapMembersToParticipants,
  type MeetingDtoWithRecording,
} from '../modules/meeting-details-mapper';

import type { MeetingDetails, MeetingRecordingAsset } from '../types';

export const mapMeetingDetails = (
  payload: MeetingDtoWithRecording,
  options: {
    placeholder: MeetingRecordingAsset;
    locale: string;
    titleFallback: string;
    projectFallback: string;
  },
): MeetingDetails => {
  const participants = mapMembersToParticipants(payload.members);
  const { companyId } = normalizeMeetingAccess(payload);
  const duration = formatDurationFromSeconds(
    (payload as { record_duration_sec?: number | string | null }).record_duration_sec,
  );

  return {
    id: payload.id,
    title: payload.title ?? options.titleFallback,
    platform: extractPlatform(payload.url),
    participantsCount: participants.length,
    datetime: formatDateTime(payload.start_datetime, options.locale),
    project: payload.project_title ?? options.projectFallback,
    projectId: payload.project_id ?? null,
    companyId,
    duration,
    url: payload.url ?? undefined,
    participants,
    recording: buildRecording(payload, options.placeholder),
  };
};

/**
 * Загружает детали встречи и преобразует ответ API в view-модель страницы просмотра.
 * Принимает `meetingId` и возвращает данные встречи, ошибку, флаги запроса и `refetch`.
 */
export const useMeetingDetails = (meetingId?: string | null) => {
  const { t, i18n } = useTranslation('meetings');
  // Вычисляет placeholder записи с локализованными подписями.
  const recordingPlaceholder = useMemo(() => buildMeetingRecordingPlaceholder(t), [t]);
  const meetingIdValue = meetingId ?? '';
  const query = useMeetingsGetOneMeetingApiV1MeetingMeetingId<MeetingDtoWithRecording>(
    {
      meeting_id: meetingIdValue,
    },
    {
      client: kubbAuthClientConfig,
      query: {
        select: (response): MeetingDtoWithRecording => response.data,
      },
    },
  );

  // Преобразует сырой DTO встречи в структуру, удобную для UI страницы.
  const meeting = useMemo(() => {
    if (!query.data) {
      return null;
    }

    return mapMeetingDetails(query.data, {
      placeholder: recordingPlaceholder,
      locale: i18n.language,
      titleFallback: t('view.fallbacks.no_title'),
      projectFallback: t('view.fallbacks.no_project'),
    });
  }, [i18n.language, query.data, recordingPlaceholder, t]);

  const errorMessage = query.isError ? formatApiErrorMessage(parseApiError(query.error).detail) : undefined;

  return {
    meeting,
    rawMeeting: query.data,
    isLoading: query.isLoading,
    isSuccess: query.isSuccess,
    isError: query.isError,
    error: query.error,
    errorMessage,
    refetch: query.refetch,
  };
};
