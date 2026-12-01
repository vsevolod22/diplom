import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuthStore } from '@/features/auth';
import type {
  NotificationEntity,
  NotificationGroupType,
  NotificationStatus,
  NotificationType,
} from '../../model/types/notifications.types';
import {
  groupNotificationEntities,
  upsertNotificationEntity,
} from '../../model/adapters/notification-dialog-adapter';
import { useArchiveNotification } from '../../model/api/use-archive-notification';
import { useClearAllNotifications } from '../../model/api/use-clear-all-notifications';
import { useClearNotificationsGroup } from '../../model/api/use-clear-notifications-group';
import type { NotificationClearGroup } from '../../model/api/use-clear-notifications-group';
import { useMarkNotificationAck } from '../../model/api/use-mark-notification-ack';
import { useMarkNotificationRead } from '../../model/api/use-mark-notification-read';
import { type NotificationSocketMessage } from './use-notification-dialog-socket';
import { useNotificationSync } from './use-notification-sync';
import {
  canNavigateNotification,
  deriveNotificationCountersFromItems,
  getNotificationReadTargetStatus,
  isNotificationReadActionRequired,
} from '../../model/utils/notification-dialog-items';
import { publishNotificationHighlightForNavigation } from '../../model/utils/notification-navigation-highlight';
import { navigateToNotificationContext } from '../../model/utils/notification-dialog-navigation';
import {
  applyNotificationSocketMessage,
  extractCreatedNotificationFromSocketMessage,
  isKnownNotificationSocketEvent,
} from '../../model/utils/notification-dialog-socket-events';
import { useNotificationDialogSocket } from './use-notification-dialog-socket';

const NOTIFICATION_GROUP_MAP: Record<
  NotificationGroupType,
  { apiGroup: NotificationClearGroup; notificationType: NotificationType }
> = {
  important: { apiGroup: 'action', notificationType: 'action' },
  system: { apiGroup: 'system', notificationType: 'system' },
  info: { apiGroup: 'info', notificationType: 'info' },
};

const showNotificationToast = (notification: NotificationEntity) => {
  const message = {
    description: notification.title,
  };

  if (notification.type === 'info') {
    toast.info('Уведомление', message);
    return;
  }

  if (notification.type === 'action') {
    toast.warning('Уведомление', message);
    return;
  }

  toast('Уведомление', message);
};

export const useNotificationDialog = () => {
  const navigate = useNavigate();
  const accessToken = useAuthStore((state) => state.access_token);

  const {
    items,
    itemsRef,
    setItemsState,
    countersQuery,
    notificationsQuery,
    invalidateNotificationQueries,
    hardResync,
    hardResyncRef,
    requestHardResyncRef,
  } = useNotificationSync();

  const [clearingGroupType, setClearingGroupType] = useState<NotificationGroupType | null>(null);

  const { markNotificationReadAsync, isPending: isMarkReadPending } = useMarkNotificationRead();
  const { markNotificationAckAsync, isPending: isMarkAckPending } = useMarkNotificationAck();
  const { clearAllNotificationsAsync, isPending: isClearAllPending } = useClearAllNotifications();
  const { clearNotificationsGroupAsync, isPending: isClearGroupPending } = useClearNotificationsGroup();
  const { archiveNotificationAsync, isPending: isArchiveNotificationPending } = useArchiveNotification();

  const handleNotificationSocketEventRef = useRef<(message: NotificationSocketMessage) => void>(
    () => undefined,
  );

  const handleNotificationSocketEvent = useCallback(
    (message: NotificationSocketMessage) => {
      if (!isKnownNotificationSocketEvent(message.event)) {
        console.warn(`Unknown notifications WS event: ${message.event}`);
        return;
      }

      const createdNotification = extractCreatedNotificationFromSocketMessage(message);
      if (createdNotification && !itemsRef.current.some((item) => item.id === createdNotification.id)) {
        showNotificationToast(createdNotification);
      }

      setItemsState((currentItems) => applyNotificationSocketMessage(currentItems, message));
    },
    [setItemsState, itemsRef],
  );

  useEffect(() => {
    handleNotificationSocketEventRef.current = handleNotificationSocketEvent;
  }, [handleNotificationSocketEvent]);

  useNotificationDialogSocket({
    accessToken,
    isWsDebugEnabled: import.meta.env.DEV,
    onReconnectResync: () => {
      requestHardResyncRef.current('reconnect');
    },
    onMessage: (message) => {
      handleNotificationSocketEventRef.current(message);
    },
  });

  const handleRetry = useCallback(() => {
    hardResync();
  }, [hardResync]);

  const updateNotificationStatus = useCallback(
    (notificationId: string, status: NotificationStatus) => {
      setItemsState((currentItems) => {
        const targetNotification = currentItems.find((item) => item.id === notificationId);
        if (!targetNotification) {
          return currentItems;
        }

        return upsertNotificationEntity(currentItems, {
          ...targetNotification,
          status,
        });
      });
    },
    [setItemsState],
  );

  const handleOpenNotification = useCallback(
    async (notification: NotificationEntity): Promise<boolean> => {
      const canNavigate = canNavigateNotification(notification);

      if (isNotificationReadActionRequired(notification)) {
        try {
          if (notification.type === 'info') {
            await markNotificationReadAsync(notification.id);
          } else {
            await markNotificationAckAsync(notification.id);
          }

          updateNotificationStatus(notification.id, getNotificationReadTargetStatus(notification));
        } catch {
          // Ошибки read/ack не должны ронять диалог.
        } finally {
          invalidateNotificationQueries('counters');
        }
      }

      if (!canNavigate || !notification.contextUrl) {
        return false;
      }

      publishNotificationHighlightForNavigation(notification);

      return navigateToNotificationContext(navigate, notification.contextUrl, {
        targetCommentId: notification.targetCommentId,
        targetReplyToId: notification.targetReplyToId,
      });
    },
    [
      invalidateNotificationQueries,
      markNotificationAckAsync,
      markNotificationReadAsync,
      navigate,
      updateNotificationStatus,
    ],
  );

  const handleArchiveNotification = useCallback(
    async (notificationId: string) => {
      try {
        await archiveNotificationAsync(notificationId);
        setItemsState((currentItems) => currentItems.filter((item) => item.id !== notificationId));
      } catch {
        // Ошибки archive не должны ронять диалог.
      } finally {
        invalidateNotificationQueries('all');
      }
    },
    [archiveNotificationAsync, invalidateNotificationQueries, setItemsState],
  );

  const handleClearAll = useCallback(async () => {
    if (isClearAllPending || clearingGroupType !== null) {
      return;
    }

    try {
      await clearAllNotificationsAsync();
      setItemsState(() => []);
    } catch {
      // Ошибки clear-all не должны ронять диалог.
    } finally {
      invalidateNotificationQueries('all');
    }
  }, [
    clearAllNotificationsAsync,
    clearingGroupType,
    invalidateNotificationQueries,
    isClearAllPending,
    setItemsState,
  ]);

  const handleClearGroup = useCallback(
    async (groupType: NotificationGroupType) => {
      if (clearingGroupType !== null || isClearGroupPending || isClearAllPending) {
        return;
      }

      const { notificationType, apiGroup } = NOTIFICATION_GROUP_MAP[groupType];
      if (!items.some((item) => item.type === notificationType)) {
        return;
      }

      setClearingGroupType(groupType);

      try {
        await clearNotificationsGroupAsync(apiGroup);
        setItemsState((currentItems) => currentItems.filter((item) => item.type !== notificationType));
      } catch {
        // Ошибки clear-group не должны ронять диалог.
      } finally {
        setClearingGroupType(null);
        invalidateNotificationQueries('all');
      }
    },
    [
      clearingGroupType,
      clearNotificationsGroupAsync,
      invalidateNotificationQueries,
      isClearAllPending,
      isClearGroupPending,
      items,
      setItemsState,
    ],
  );

  const groups = useMemo(() => groupNotificationEntities(items), [items]);
  const localCounters = useMemo(() => deriveNotificationCountersFromItems(items), [items]);
  const counters = countersQuery.data ?? localCounters;
  const hasIndicator = counters.unread > 0 || localCounters.unread > 0;

  return {
    groups,
    hasIndicator,
    isLoading: notificationsQuery.isLoading,
    isError: notificationsQuery.isError,
    isReadActionPending: isMarkReadPending || isMarkAckPending,
    isClearAllPending,
    clearingGroupType,
    isArchiveNotificationPending,
    handleRetry,
    handleOpenNotification,
    handleArchiveNotification,
    handleClearAll,
    handleClearGroup,
  };
};
