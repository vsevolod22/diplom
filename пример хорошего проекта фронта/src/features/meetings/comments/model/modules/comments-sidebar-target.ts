export interface PendingCommentTarget {
  primaryId: string;
  fallbackId: string | null;
}

export interface ResolvePendingCommentTargetParams {
  targetCommentId?: string | null;
  targetReplyToId?: string | null;
}

export const normalizeCommentTargetId = (value: string | null | undefined): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
};

export const resolvePendingCommentTarget = ({
  targetCommentId,
  targetReplyToId,
}: ResolvePendingCommentTargetParams): PendingCommentTarget | null => {
  const normalizedTargetCommentId = normalizeCommentTargetId(targetCommentId);
  const normalizedTargetReplyToId = normalizeCommentTargetId(targetReplyToId);
  const primaryId = normalizedTargetCommentId ?? normalizedTargetReplyToId;
  const fallbackId =
    normalizedTargetCommentId &&
    normalizedTargetReplyToId &&
    normalizedTargetReplyToId !== normalizedTargetCommentId
      ? normalizedTargetReplyToId
      : null;

  if (!primaryId) {
    return null;
  }

  return { primaryId, fallbackId };
};

export const resolvePendingCommentHighlight = (
  pendingTarget: PendingCommentTarget,
  isVisible: (commentId: string) => boolean,
): string | null => {
  if (isVisible(pendingTarget.primaryId)) {
    return pendingTarget.primaryId;
  }

  if (pendingTarget.fallbackId && isVisible(pendingTarget.fallbackId)) {
    return pendingTarget.fallbackId;
  }

  return null;
};
