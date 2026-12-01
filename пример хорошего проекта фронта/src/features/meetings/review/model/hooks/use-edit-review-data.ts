import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  isMeetingDetailQueryKey,
  useMeetingSummary,
} from '@/features/meetings/core';
import { useTodoProjectAssignees } from '@/features/meetings/todo';

export interface UseEditReviewDataParams {
  meetingId?: string | null;
  projectId?: string | null;
  enabled?: boolean;
}

/**
 * Загружает summary встречи и участников проекта.
 * @param meetingId ID встречи для загрузки summary.
 * @param projectId ID проекта для загрузки участников.
 * @param enabled Флаг активации загрузки.
 * Возвращает список ассайни и статусы загрузки/ошибок summary.
 */
export const useEditReviewData = ({ meetingId, projectId, enabled = true }: UseEditReviewDataParams) => {
  const queryClient = useQueryClient();
  const summaryQuery = useMeetingSummary({ meetingId, enabled });
  const { projectAssignees, isProjectUsersLoading } = useTodoProjectAssignees(projectId);
  const meetingRefreshSnapshotRef = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || !meetingId) {
      meetingRefreshSnapshotRef.current = null;
    }
  }, [enabled, meetingId]);

  useEffect(() => {
    if (!enabled || !meetingId || !summaryQuery.isFinished || !summaryQuery.summary) {
      return;
    }

    const refreshSignature = `${meetingId}:${JSON.stringify(summaryQuery.summary)}`;
    if (meetingRefreshSnapshotRef.current === refreshSignature) {
      return;
    }
    meetingRefreshSnapshotRef.current = refreshSignature;

    void queryClient.invalidateQueries({
      predicate: (query) => {
        return isMeetingDetailQueryKey(query.queryKey, meetingId);
      },
    });
  }, [enabled, meetingId, queryClient, summaryQuery.isFinished, summaryQuery.summary]);

  return {
    summary: enabled ? summaryQuery.summary ?? null : null,
    projectAssignees,
    isProjectUsersLoading,
    isLoadingSummary: Boolean(enabled && meetingId) && (summaryQuery.isLoading || summaryQuery.isFetching),
    isSummaryTooEarly: summaryQuery.isProcessing,
    isSummaryProcessing: summaryQuery.isProcessing,
    isSummaryNoAudio: summaryQuery.isNoAudio,
    summaryProgressStage: summaryQuery.progressStage ?? null,
    summaryProgress: summaryQuery.progressPercent ?? null,
    isSummaryError: summaryQuery.isError,
    summaryErrorMessage: summaryQuery.errorMessage,
  };
};
