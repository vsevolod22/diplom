import type { QueryKey } from '@tanstack/react-query';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import {
  meetingsGetOneMeetingApiV1MeetingMeetingId,
  useMeetingsDeleteMeetingApiV1MeetingMeetingId,
} from '@/shared/api/kubb';
import {
  kubbAuthClientConfig,
  kubbAuthHookClientOptions,
} from '@/shared/api/kubb-client-config';
import { getParsedErrorDetail } from '@/shared/api/parse-api-error';
import { queryClient } from '@/shared/api/query-client';
import { isRecord } from '@/shared/utils';
import { getMeetingItems, replaceMeetingItems } from '../modules/meeting-list';
import { isMeetingDetailQueryKey, isMeetingListQueryKey, isProjectMeetingsQueryKey } from './meeting-query-keys';


const extractProjectIdFromMeetingData = (data: unknown): string | null => {
  if (!isRecord(data)) {
    return null;
  }

  const rawProjectId =
    (data as { project_id?: unknown; projectId?: unknown }).project_id ??
    (data as { project_id?: unknown; projectId?: unknown }).projectId;

  if (typeof rawProjectId === 'string' && rawProjectId.trim()) {
    return rawProjectId.trim();
  }

  if (typeof rawProjectId === 'number' && Number.isFinite(rawProjectId)) {
    return String(rawProjectId);
  }

  return null;
};

const getCachedMeetingProjectId = (meetingId: string): string | null => {
  const matches = queryClient.getQueriesData({
    predicate: (query) => isMeetingDetailQueryKey(query.queryKey, meetingId),
  });

  for (const [, data] of matches) {
    const projectId = extractProjectIdFromMeetingData(data);
    if (projectId) {
      return projectId;
    }
  }

  return null;
};

const fetchMeetingProjectId = async (meetingId: string): Promise<string | null> => {
  try {
    const { data } = await meetingsGetOneMeetingApiV1MeetingMeetingId(
      {
        meeting_id: meetingId,
      },
      kubbAuthClientConfig,
    );

    return extractProjectIdFromMeetingData(data);
  } catch {
    return null;
  }
};

const resolveMeetingProjectId = async (meetingId: string): Promise<string | null> => {
  const cached = getCachedMeetingProjectId(meetingId);
  if (cached) {
    return cached;
  }

  return await fetchMeetingProjectId(meetingId);
};

export const useDeleteMeeting = () => {
  const mutation = useMeetingsDeleteMeetingApiV1MeetingMeetingId(kubbAuthHookClientOptions);
  type QuerySnapshot = { queryKey: QueryKey; data: unknown };

  const restoreMeetingSnapshots = (snapshots: {
    listSnapshots: QuerySnapshot[];
    detailSnapshots: QuerySnapshot[];
  }) => {
    snapshots.listSnapshots.forEach(({ queryKey, data }) => {
      queryClient.setQueryData(queryKey, data);
    });
    snapshots.detailSnapshots.forEach(({ queryKey, data }) => {
      queryClient.setQueryData(queryKey, data);
    });
  };

  const invalidateQueries = (meetingId: string, projectId?: string | null) => {
    void queryClient.invalidateQueries({
      predicate: (query) => {
        const key = query.queryKey;
        if (isMeetingListQueryKey(key)) {
          return true;
        }

        return isMeetingDetailQueryKey(key, meetingId);
      },
    });

    void queryClient.invalidateQueries({
      predicate: (query) => isProjectMeetingsQueryKey(query.queryKey, projectId ?? undefined),
    });
  };

  const optimisticallyRemoveMeeting = (
    meetingId: string,
  ): {
    listSnapshots: QuerySnapshot[];
    detailSnapshots: QuerySnapshot[];
  } => {
    const listSnapshots: QuerySnapshot[] = queryClient
      .getQueriesData({
        predicate: (query) => isMeetingListQueryKey(query.queryKey),
      })
      .flatMap(([queryKey, data]) =>
        Array.isArray(queryKey) ? [{ queryKey: queryKey as QueryKey, data }] : [],
      );

    listSnapshots.forEach(({ queryKey, data }: QuerySnapshot) => {
      if (!data) {
        return;
      }

      if (Array.isArray(data)) {
        const next = data.filter((item) => (item as { id?: string | null })?.id !== meetingId);
        queryClient.setQueryData(queryKey, next);
        return;
      }

      if (typeof data === 'object' && 'pages' in data) {
        const dataRecord = data as { pages: unknown[]; pageParams?: unknown[] };
        if (!Array.isArray(dataRecord.pages)) {
          return;
        }

        const nextPages = dataRecord.pages.map((page) => {
          const items = getMeetingItems(page);
          if (!items.length) {
            return page;
          }

          const nextItems = items.filter((item) => item.id !== meetingId);
          return replaceMeetingItems(page, nextItems);
        });
        queryClient.setQueryData(queryKey, { ...dataRecord, pages: nextPages });
      }
    });

    const detailSnapshots: QuerySnapshot[] = queryClient
      .getQueriesData({
        predicate: (query) => {
          return isMeetingDetailQueryKey(query.queryKey, meetingId);
        },
      })
      .flatMap(([queryKey, data]) =>
        Array.isArray(queryKey) ? [{ queryKey: queryKey as QueryKey, data }] : [],
      );

    detailSnapshots.forEach(({ queryKey }: QuerySnapshot) => {
      queryClient.removeQueries({ queryKey, exact: true });
      queryClient.setQueryData(queryKey, undefined);
    });

    return { listSnapshots, detailSnapshots };
  };

  const deleteMeeting = (meetingId: string) => {
    const projectIdPromise = resolveMeetingProjectId(meetingId);
    const snapshots = optimisticallyRemoveMeeting(meetingId);
    mutation.mutate(
      { meeting_id: meetingId },
      {
        onError: () => {
          restoreMeetingSnapshots(snapshots);
        },
        onSuccess: () => {
          void projectIdPromise.then((projectId) => {
            invalidateQueries(meetingId, projectId);
          });
        },
      },
    );
  };

  const deleteMeetingAsync = async (meetingId: string) => {
    const projectIdPromise = resolveMeetingProjectId(meetingId);
    const snapshots = optimisticallyRemoveMeeting(meetingId);
    const result = await mutation.mutateAsync(
      { meeting_id: meetingId },
      {
        onError: () => {
          restoreMeetingSnapshots(snapshots);
        },
      },
    );
    const projectId = await projectIdPromise;
    invalidateQueries(meetingId, projectId);
    return result;
  };

  const errorMessage = mutation.isError ? formatApiErrorMessage(getParsedErrorDetail(mutation.error)) : undefined;

  return {
    deleteMeeting,
    deleteMeetingAsync,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    errorMessage,
  };
};
