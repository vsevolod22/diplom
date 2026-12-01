import { useEffect } from 'react';

import {
  NOTIFICATION_NAVIGATION_HIGHLIGHT_DURATION_MS,
  type NotificationNavigationHighlightScope,
  useNotificationNavigationHighlight,
} from '@/shared/utils/notification-navigation-highlight';

interface UseProjectHighlightScopesParams {
  projectId: string | undefined;
  setActiveHighlightScopes: (scopes: Set<NotificationNavigationHighlightScope>) => void;
}

export const useProjectHighlightScopes = ({
  projectId,
  setActiveHighlightScopes,
}: UseProjectHighlightScopesParams) => {
  const projectHighlightRequest = useNotificationNavigationHighlight({
    entityType: 'project',
    entityId: projectId ?? null,
    path: projectId ? `/projects/${projectId}` : null,
  });

  useEffect(() => {
    if (!projectHighlightRequest) {
      return;
    }

    setActiveHighlightScopes(new Set(projectHighlightRequest.scopes));
    const timeoutId = window.setTimeout(() => {
      setActiveHighlightScopes(new Set());
    }, NOTIFICATION_NAVIGATION_HIGHLIGHT_DURATION_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [projectHighlightRequest, setActiveHighlightScopes]);
};
