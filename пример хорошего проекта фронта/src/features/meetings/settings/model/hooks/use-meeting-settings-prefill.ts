import { useEffect, useRef } from 'react';

import type { UseQueryResult } from '@tanstack/react-query';

import type { MeetingDTO } from '@/shared/api/kubb/types';
import { mapMeetingToMeetingFormValues, type MeetingFormController } from '@/features/meetings/form';

type MeetingSettingsPrefillQuery = Pick<UseQueryResult<MeetingDTO>, 'data'>;

interface UseMeetingSettingsPrefillOptions {
  /** RHF-контроллер формы встречи. */
  form: MeetingFormController;
  /** Идентификатор редактируемой встречи. */
  meetingId: string | null;
  /** Снимок query с деталями встречи. */
  meetingQuery: MeetingSettingsPrefillQuery;
  /** Открыт ли диалог настроек. */
  open: boolean;
}

/**
 * Заполняет форму настроек встречи из query-снимка.
 * В отличие от editor-prefill не знает ничего про маршрут и черновики.
 */
export const useMeetingSettingsPrefill = ({
  form,
  meetingId,
  meetingQuery,
  open,
}: UseMeetingSettingsPrefillOptions) => {
  const { getValues, reset } = form;
  const appliedMeetingIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      appliedMeetingIdRef.current = null;
      return;
    }

    if (!meetingId || !meetingQuery.data || appliedMeetingIdRef.current === meetingId) {
      return;
    }

    reset(mapMeetingToMeetingFormValues(getValues(), meetingQuery.data), {
      keepDirtyValues: true,
    });
    appliedMeetingIdRef.current = meetingId;
  }, [getValues, meetingId, meetingQuery.data, open, reset]);
};
