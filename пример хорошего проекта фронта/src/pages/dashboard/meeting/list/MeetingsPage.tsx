import { mapMeeting, MeetingsCard, SaveRecordingModal, ScreenRecorder, StartRecordingModal } from '@/features/meetings';
import { CreateProjectDialog } from '@/features/projects';
import { getMeetingItems, getMeetingsNextCursor, meetingQueryKeys, type Meeting, type MeetingsSortBy, type MeetingsSortDir } from '@/features/meetings';
import { useListProjects } from '@/features/projects';
import { kubbAuthRequestClient } from '@/shared/api/request-client';
import { useDebounceValue, useIsMobile, useRecordingFlow } from '@/shared/hooks';
import { UnsavedChangesDialog } from '@/shared/ui';
import { mapProjectsToRecordingOptions } from '@/shared/utils';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useMeetingsInfiniteScroll } from './model/hooks/useMeetingsInfiniteScroll';
import { MeetingsPageHeader } from './modules/MeetingsPageHeader';

const SEARCH_DEBOUNCE_MS = 300;

const MeetingsPage = () => {
  const navigate = useNavigate();
  const { t } = useTranslation(['meetings', 'main', 'global']);
  const isMobile = useIsMobile();
  const [searchValue, setSearchValue] = useState('');
  const debouncedSearchValue = useDebounceValue(searchValue, SEARCH_DEBOUNCE_MS);
  const [sortBy, setSortBy] = useState<MeetingsSortBy>('start_datetime');
  const [sortDir, setSortDir] = useState<MeetingsSortDir>('desc');
  const [isCreateProjectDialogOpen, setIsCreateProjectDialogOpen] = useState(false);

  const handleSortChange = useCallback((nextSortBy: MeetingsSortBy) => {
    if (nextSortBy === sortBy) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortBy(nextSortBy);
    setSortDir('desc');
  }, [sortBy]);

  const meetingsQuery = useInfiniteQuery({
    queryKey: meetingQueryKeys.list({
      title: debouncedSearchValue,
      time_days: 0,
      sep: '|',
      status: 'active',
      is_delete: false,
      limit: 10,
      sort_by: sortBy,
      sort_dir: sortDir,
    }),
    initialPageParam: '',
    queryFn: async ({ pageParam, signal }) => {
      const cursor = pageParam.length > 0 ? pageParam : undefined;
      const response = await kubbAuthRequestClient({
        method: 'GET',
        url: '/api/v1/meeting/',
        params: {
          title: debouncedSearchValue,
          time_days: 0,
          sep: '|',
          status: 'active',
          is_delete: false,
          limit: 10,
          sort_by: sortBy,
          sort_dir: sortDir,
          ...(cursor ? { cursor } : {}),
        },
        signal,
      });
      return response.data ?? { items: [], next_cursor: null };
    },
    getNextPageParam: (lastPage) => getMeetingsNextCursor(lastPage),
    placeholderData: keepPreviousData,
  });

  const meetings: Meeting[] = useMemo(() => {
    const pages = meetingsQuery.data?.pages ?? [];
    const list = pages.flatMap((page) => getMeetingItems(page));
    return list.map(mapMeeting);
  }, [meetingsQuery.data]);
  const meetingsCount = meetings.length;
  const hasMeetingsData = Boolean(meetingsQuery.data?.pages?.length);
  const isInitialMeetingsLoading = meetingsQuery.isLoading && !hasMeetingsData;
  const isMeetingsBackgroundFetching =
    meetingsQuery.isFetching && !isInitialMeetingsLoading && !meetingsQuery.isFetchingNextPage;

  const handleMeetingsEndReached = useCallback(() => {
    if (!meetingsQuery.hasNextPage || meetingsQuery.isFetchingNextPage) {
      return;
    }
    void meetingsQuery.fetchNextPage();
  }, [meetingsQuery.fetchNextPage, meetingsQuery.hasNextPage, meetingsQuery.isFetchingNextPage]);

  const { meetingsScrollRef, setMeetingsEndRef } = useMeetingsInfiniteScroll({
    isMobile,
    meetingsCount,
    hasNextPage: meetingsQuery.hasNextPage,
    isFetchingNextPage: meetingsQuery.isFetchingNextPage,
    onReachEnd: handleMeetingsEndReached,
  });

  const { projects: projectsList = [], isLoading: isProjectsLoading, refetch: refetchProjects } = useListProjects({ status: 'active' });
  const recordingProjectOptions = useMemo(() => mapProjectsToRecordingOptions(projectsList), [projectsList]);
  const { startRecordingModalProps, saveRecordingModalProps, screenRecorder, openStartRecordingModal, setSelectedProjectForRecording, errorDialogProps } = useRecordingFlow({ projectOptions: recordingProjectOptions, projectsLoading: isProjectsLoading });

  const handleCreateProject = () => setIsCreateProjectDialogOpen(true);
  const handleUploadSelect = () => navigate('/meetings/upload');

  return (
    <>
      <StartRecordingModal {...startRecordingModalProps} onCreateProject={handleCreateProject} />
      <SaveRecordingModal {...saveRecordingModalProps} />
      {screenRecorder.shouldRender && <ScreenRecorder {...screenRecorder.props} />}
      <CreateProjectDialog
        open={isCreateProjectDialogOpen}
        onOpenChange={(open) => {
          setIsCreateProjectDialogOpen(open);
          if (!open) {
            refetchProjects?.();
          }
        }}
        onSuccess={(project) => {
          setIsCreateProjectDialogOpen(false);
          setSelectedProjectForRecording(project.id);
          refetchProjects?.();
        }}
      />
      <UnsavedChangesDialog {...errorDialogProps} />
      <div className="relative flex h-(--main-height) min-h-0 flex-col gap-7.5 p-5 md:overflow-hidden lg:px-11 lg:py-12">
        <MeetingsPageHeader
          t={t}
          search={searchValue}
          onSearchChange={setSearchValue}
          onStartMeeting={openStartRecordingModal}
          onUploadMeeting={handleUploadSelect}
        />
        <div ref={meetingsScrollRef} className="flex-1 min-h-0 md:overflow-auto">
          <MeetingsCard
            isLoading={isInitialMeetingsLoading}
            isBackgroundFetching={isMeetingsBackgroundFetching}
            isFetchingNextPage={meetingsQuery.isFetchingNextPage}
            data={meetings}
            optionalColumns={['project', 'actions']}
            isSearching={Boolean(searchValue.trim())}
            className="h-full"
            sortState={{ sortBy, sortDir }}
            onSortChange={handleSortChange}
            endSlot={meetingsQuery.hasNextPage ? <div ref={setMeetingsEndRef} className="mx-auto h-1 w-[80%]" /> : null}
          />
        </div>
      </div>
    </>
  );
};

export default MeetingsPage;
