import type { MeetingDTO, MeetingListResponseDTO } from '@/shared/api/kubb/types';

export const getMeetingItems = (payload: unknown): MeetingDTO[] => {
  if (Array.isArray(payload)) {
    return payload as MeetingDTO[];
  }

  if (payload && typeof payload === 'object') {
    const items = (payload as MeetingListResponseDTO).items;
    return Array.isArray(items) ? items : [];
  }

  return [];
};

export const getMeetingsNextCursor = (payload: unknown): string | undefined => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return undefined;
  }

  const nextCursor = (payload as MeetingListResponseDTO).next_cursor;
  return typeof nextCursor === 'string' && nextCursor.length > 0 ? nextCursor : undefined;
};

export const replaceMeetingItems = (
  payload: unknown,
  nextItems: MeetingDTO[],
): MeetingDTO[] | MeetingListResponseDTO | unknown => {
  if (Array.isArray(payload)) {
    return nextItems;
  }

  if (payload && typeof payload === 'object') {
    return { ...(payload as MeetingListResponseDTO), items: nextItems };
  }

  return payload;
};
