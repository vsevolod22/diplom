import { getMeetingItems, mapMeeting, type Meeting, type MeetingsSortBy, type MeetingsSortDir } from '@/features/meetings';
import { useCallback, useMemo, useState } from 'react';
import { useMainMeetingsQuery } from './api/use-main-meetings-query';
import { DEFAULT_MAIN_MEETINGS_SORT } from './constants/main-page.constants';

export const useMainMeetings = () => {
  const [sortBy, setSortBy] = useState<MeetingsSortBy>(DEFAULT_MAIN_MEETINGS_SORT.sortBy);
  const [sortDir, setSortDir] = useState<MeetingsSortDir>(DEFAULT_MAIN_MEETINGS_SORT.sortDir);

  const handleSortChange = useCallback(
    (nextSortBy: MeetingsSortBy): void => {
      if (nextSortBy === sortBy) {
        setSortDir((previousSortDir) => (previousSortDir === 'asc' ? 'desc' : 'asc'));
        return;
      }
      setSortBy(nextSortBy);
      setSortDir('desc');
    },
    [sortBy],
  );

  const meetingsQuery = useMainMeetingsQuery({ sortBy, sortDir });

  const meetings = useMemo(
    (): Meeting[] => getMeetingItems(meetingsQuery.data).map(mapMeeting),
    [meetingsQuery.data],
  );

  const isMeetingsLoading = meetingsQuery.isLoading && meetings.length === 0;
  const isMeetingsBackgroundFetching = meetingsQuery.isFetching && !isMeetingsLoading;

  return {
    meetings,
    sortBy,
    sortDir,
    isMeetingsLoading,
    isMeetingsBackgroundFetching,
    handleSortChange,
  };
};
