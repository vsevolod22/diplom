import { useMeetingsGetListMeetingsApiV1Meeting } from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import type { MeetingListResponseDTO } from '@/shared/api/kubb/types';
import type { MeetingsSortBy, MeetingsSortDir } from '@/features/meetings';
import { MAIN_MEETINGS_BASE_QUERY } from '../constants/main-page.constants';

interface UseMainMeetingsQueryParams {
  sortBy: MeetingsSortBy;
  sortDir: MeetingsSortDir;
}

export const useMainMeetingsQuery = ({ sortBy, sortDir }: UseMainMeetingsQueryParams) => {
  return useMeetingsGetListMeetingsApiV1Meeting<MeetingListResponseDTO>(
    {
      params: {
        ...MAIN_MEETINGS_BASE_QUERY,
        sort_by: sortBy,
        sort_dir: sortDir,
      },
    },
    {
      client: kubbAuthClientConfig,
      query: {
        placeholderData: (previousData) => previousData,
        select: (response): MeetingListResponseDTO => response.data,
      },
    },
  );
};
