import { useEffect } from 'react';

import type { MeetingFormController } from '@/features/meetings/form';

interface UploadMeetingLocationState {
  /** Предвыбранный проект из маршрута. */
  projectId?: string | null;
  /** Предвыбранное название проекта из маршрута. */
  projectTitle?: string | null;
}

interface UseUploadMeetingPrefillOptions {
  /** RHF-контроллер формы встречи. */
  form: MeetingFormController;
  /** Данные маршрута для prefill upload-сценария. */
  locationState?: UploadMeetingLocationState | null;
}

/**
 * Однократно подставляет проект из `locationState` в upload-форму.
 */
export const useUploadMeetingPrefill = ({
  form,
  locationState,
}: UseUploadMeetingPrefillOptions) => {
  const { setValue } = form;

  useEffect(() => {
    if (!locationState) {
      return;
    }

    if (locationState.projectId !== undefined && locationState.projectId !== null) {
      setValue('projectId', locationState.projectId);
    }

    if (locationState.projectTitle !== undefined && locationState.projectTitle !== null) {
      setValue('projectTitle', locationState.projectTitle);
    }
  }, [locationState?.projectId, locationState?.projectTitle, setValue]);
};
