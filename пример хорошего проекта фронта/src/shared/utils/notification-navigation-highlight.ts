import { useEffect, useState } from 'react';

export type NotificationNavigationEntityType = 'project' | 'meeting';

export type NotificationNavigationHighlightScope =
  | 'project-title'
  | 'project-description'
  | 'meeting-title'
  | 'meeting-datetime'
  | 'meeting-summary'
  | 'meeting-transcript';

export interface NotificationNavigationHighlightRequest {
  requestId: string;
  entityType: NotificationNavigationEntityType;
  entityId: string | null;
  path: string;
  eventKey: string | null;
  scopes: NotificationNavigationHighlightScope[];
  createdAt: number;
  expiresAt: number;
}

export interface NotificationNavigationHighlightMatcher {
  entityType: NotificationNavigationEntityType;
  entityId?: string | null;
  path?: string | null;
}

interface NotificationNavigationHighlightPublishInput {
  entityType: NotificationNavigationEntityType;
  entityId?: string | null;
  path: string;
  eventKey?: string | null;
  scopes: NotificationNavigationHighlightScope[];
}

const HIGHLIGHT_EVENT_NAME = 'notification-navigation-highlight';
const PENDING_REQUEST_TTL_MS = 15_000;
export const NOTIFICATION_NAVIGATION_HIGHLIGHT_DURATION_MS = 6_000;

const highlightEventTarget = new EventTarget();
const pendingHighlightRequests = new Map<string, NotificationNavigationHighlightRequest>();
let highlightRequestSequence = 0;

const normalizePath = (value: string): string => {
  const trimmed = value.trim();
  if (!trimmed) {
    return '/';
  }

  try {
    const baseOrigin = typeof window === 'undefined' ? 'https://notifications.local' : window.location.origin;
    const parsed = new URL(trimmed, baseOrigin);
    return parsed.pathname.replace(/\/+$/, '') || '/';
  } catch {
    return (trimmed.startsWith('/') ? trimmed : `/${trimmed}`).replace(/\/+$/, '') || '/';
  }
};

const cleanupExpiredRequests = () => {
  const now = Date.now();

  pendingHighlightRequests.forEach((request, requestId) => {
    if (request.expiresAt <= now) {
      pendingHighlightRequests.delete(requestId);
    }
  });
};

const matchesRequest = (
  matcher: NotificationNavigationHighlightMatcher,
  request: NotificationNavigationHighlightRequest,
): boolean => {
  if (matcher.entityType !== request.entityType) {
    return false;
  }

  if (matcher.entityId && request.entityId) {
    return matcher.entityId === request.entityId;
  }

  if (matcher.entityId && !request.entityId) {
    return false;
  }

  if (matcher.path) {
    return normalizePath(matcher.path) === request.path;
  }

  return true;
};

const consumeRequestById = (requestId: string): NotificationNavigationHighlightRequest | null => {
  cleanupExpiredRequests();

  const request = pendingHighlightRequests.get(requestId) ?? null;
  if (request) {
    pendingHighlightRequests.delete(requestId);
  }

  return request;
};

export const publishNotificationNavigationHighlight = ({
  entityType,
  entityId = null,
  path,
  eventKey = null,
  scopes,
}: NotificationNavigationHighlightPublishInput): NotificationNavigationHighlightRequest | null => {
  const uniqueScopes = Array.from(new Set(scopes));
  if (uniqueScopes.length === 0) {
    return null;
  }

  cleanupExpiredRequests();

  const createdAt = Date.now();
  const requestId = `notification-highlight-${createdAt}-${highlightRequestSequence++}`;
  const request: NotificationNavigationHighlightRequest = {
    requestId,
    entityType,
    entityId,
    path: normalizePath(path),
    eventKey,
    scopes: uniqueScopes,
    createdAt,
    expiresAt: createdAt + PENDING_REQUEST_TTL_MS,
  };

  pendingHighlightRequests.set(requestId, request);
  highlightEventTarget.dispatchEvent(
    new CustomEvent<NotificationNavigationHighlightRequest>(HIGHLIGHT_EVENT_NAME, {
      detail: request,
    }),
  );

  return request;
};

export const consumeNotificationNavigationHighlight = (
  matcher: NotificationNavigationHighlightMatcher,
): NotificationNavigationHighlightRequest | null => {
  cleanupExpiredRequests();

  const matchingRequests = Array.from(pendingHighlightRequests.values())
    .filter((request) => matchesRequest(matcher, request))
    .sort((left, right) => right.createdAt - left.createdAt);

  const request = matchingRequests[0] ?? null;
  if (!request) {
    return null;
  }

  pendingHighlightRequests.delete(request.requestId);
  return request;
};

export const subscribeToNotificationNavigationHighlight = (
  listener: (request: NotificationNavigationHighlightRequest) => void,
): (() => void) => {
  const handleEvent = (event: Event) => {
    const request = (event as CustomEvent<NotificationNavigationHighlightRequest>).detail;
    listener(request);
  };

  highlightEventTarget.addEventListener(HIGHLIGHT_EVENT_NAME, handleEvent);

  return () => {
    highlightEventTarget.removeEventListener(HIGHLIGHT_EVENT_NAME, handleEvent);
  };
};

export const useNotificationNavigationHighlight = (
  matcher: NotificationNavigationHighlightMatcher,
): NotificationNavigationHighlightRequest | null => {
  const [request, setRequest] = useState<NotificationNavigationHighlightRequest | null>(null);

  useEffect(() => {
    const pendingRequest = consumeNotificationNavigationHighlight(matcher);
    if (pendingRequest) {
      setRequest(pendingRequest);
    }

    return subscribeToNotificationNavigationHighlight((nextRequest) => {
      if (!matchesRequest(matcher, nextRequest)) {
        return;
      }

      const consumedRequest = consumeRequestById(nextRequest.requestId) ?? nextRequest;
      setRequest(consumedRequest);
    });
  }, [matcher.entityId, matcher.entityType, matcher.path]);

  return request;
};
