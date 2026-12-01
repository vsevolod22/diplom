export interface MeetingPageLocationState {
  openShare?: boolean;
  openParticipants?: boolean;
  targetCommentId?: string | null;
  targetReplyToId?: string | null;
  preferProjectsBackNavigation?: boolean;
}

export interface SidebarCommentNavigationTarget {
  targetCommentId: string | null;
  targetReplyToId: string | null;
  requestId: number;
}

export const normalizeLocationTargetId = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
};

export const getSearchParamValue = (
  searchParams: URLSearchParams,
  keys: readonly string[],
): string | null => {
  for (const key of keys) {
    const value = normalizeLocationTargetId(searchParams.get(key));
    if (value) {
      return value;
    }
  }
  return null;
};

export const toComparableId = (rawValue: unknown): string | null => {
  if (typeof rawValue === 'string' && rawValue.trim()) {
    return rawValue;
  }
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    return String(rawValue);
  }
  return null;
};
