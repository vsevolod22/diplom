export type NotificationDialogNavigate = (to: string) => void;

export interface NotificationDialogNavigationOptions {
  targetCommentId?: string | null;
  targetReplyToId?: string | null;
}

const INTERNAL_NAVIGATION_FALLBACK_ORIGIN = 'https://notifications.local';

const normalizeContextPath = (contextUrl: string): string => {
  const trimmed = contextUrl.trim();
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
};

const normalizeTargetValue = (value?: string | null): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
};

const appendCommentTargetsToUrl = (
  parsed: URL,
  options: NotificationDialogNavigationOptions,
): void => {
  const targetCommentId = normalizeTargetValue(options.targetCommentId);
  const targetReplyToId = normalizeTargetValue(options.targetReplyToId);

  if (targetCommentId) {
    parsed.searchParams.set('targetCommentId', targetCommentId);
  }

  if (targetReplyToId) {
    parsed.searchParams.set('targetReplyToId', targetReplyToId);
  }
};

const buildInternalTargetPath = (parsed: URL): string => {
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
};

export const navigateToNotificationContext = (
  navigate: NotificationDialogNavigate,
  contextUrl: string,
  options: NotificationDialogNavigationOptions = {},
): boolean => {
  const normalized = contextUrl.trim();
  if (!normalized) {
    return false;
  }

  try {
    const baseOrigin =
      typeof window === 'undefined' ? INTERNAL_NAVIGATION_FALLBACK_ORIGIN : window.location.origin;
    const parsed = new URL(normalized, baseOrigin);
    appendCommentTargetsToUrl(parsed, options);

    if (typeof window === 'undefined') {
      if (parsed.origin === INTERNAL_NAVIGATION_FALLBACK_ORIGIN) {
        navigate(buildInternalTargetPath(parsed));
      } else {
        navigate(parsed.toString());
      }
      return true;
    }

    if (parsed.origin !== window.location.origin) {
      window.location.assign(parsed.toString());
      return true;
    }

    navigate(buildInternalTargetPath(parsed));
    return true;
  } catch {
    navigate(normalizeContextPath(normalized));
    return true;
  }
};
