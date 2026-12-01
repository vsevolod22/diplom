import { useCallback, useEffect, useRef, useState } from 'react';
import { queryClient } from '@/shared/api/query-client';
import { isGetPathQueryKey } from '@/shared/api/query-key-utils';
import type { QueryKey } from '@tanstack/react-query';
import type { NotificationEntity } from '../../model/types/notifications.types';
import { useNotificationsQuery } from '../../model/api/use-notifications-query';
import { useNotificationCountersQuery } from '../../model/api/use-notification-counters-query';
import { normalizeNotificationDialogItems } from '../../model/utils/notification-dialog-items';

const HARD_RESYNC_THROTTLE_MS = 4_000;
const NOTIFICATIONS_LIST_PATH = '/api/v1/notifications/';
const NOTIFICATION_COUNTERS_PATH = '/api/v1/notifications/counters/';

const isNotificationsListQueryKey = (queryKey: QueryKey): boolean => {
  return isGetPathQueryKey(queryKey, NOTIFICATIONS_LIST_PATH);
};

const isNotificationCountersQueryKey = (queryKey: QueryKey): boolean => {
  return isGetPathQueryKey(queryKey, NOTIFICATION_COUNTERS_PATH);
};
const IS_WS_DEBUG = import.meta.env.DEV;

export const useNotificationSync = () => {
  const notificationsQuery = useNotificationsQuery();
  const countersQuery = useNotificationCountersQuery();

  const [items, setItems] = useState<NotificationEntity[]>([]);
  const itemsRef = useRef<NotificationEntity[]>([]);

  const notificationsRefetchRef = useRef(notificationsQuery.refetch);
  const countersRefetchRef = useRef(countersQuery.refetch);
  const hardResyncRef = useRef<() => void>(() => undefined);
  const requestHardResyncRef = useRef<(reason: string) => void>(() => undefined);
  const hardResyncLastRunAtRef = useRef(0);
  const hardResyncTimerRef = useRef<number | null>(null);

  const setItemsState = useCallback((updater: (current: NotificationEntity[]) => NotificationEntity[]) => {
    const nextItems = updater(itemsRef.current);
    itemsRef.current = nextItems;
    setItems(nextItems);
  }, []);

  useEffect(() => {
    notificationsRefetchRef.current = notificationsQuery.refetch;
  }, [notificationsQuery.refetch]);

  useEffect(() => {
    countersRefetchRef.current = countersQuery.refetch;
  }, [countersQuery.refetch]);

  useEffect(() => {
    if (!notificationsQuery.data) {
      return;
    }

    const normalizedItems = normalizeNotificationDialogItems(notificationsQuery.data.items);
    setItemsState(() => normalizedItems);
  }, [notificationsQuery.data, setItemsState]);

  const invalidateNotificationQueries = useCallback((scope: 'all' | 'counters' = 'all') => {
    void queryClient.invalidateQueries({
      predicate: (query) => {
        if (isNotificationCountersQueryKey(query.queryKey)) {
          return true;
        }

        if (scope === 'all' && isNotificationsListQueryKey(query.queryKey)) {
          return true;
        }

        return false;
      },
    });
  }, []);

  const hardResync = useCallback(() => {
    if (IS_WS_DEBUG) {
      console.info('[notifications] hard-resync');
    }

    invalidateNotificationQueries('all');
    void Promise.allSettled([notificationsRefetchRef.current(), countersRefetchRef.current()]);
  }, [invalidateNotificationQueries]);

  const requestHardResync = useCallback(
    (reason: string) => {
      if (typeof window === 'undefined') {
        hardResync();
        return;
      }

      const now = Date.now();
      const elapsed = now - hardResyncLastRunAtRef.current;
      if (elapsed >= HARD_RESYNC_THROTTLE_MS) {
        if (hardResyncTimerRef.current !== null) {
          window.clearTimeout(hardResyncTimerRef.current);
          hardResyncTimerRef.current = null;
        }

        hardResyncLastRunAtRef.current = now;
        if (IS_WS_DEBUG) {
          console.info('[notifications] hard-resync-request', { reason, mode: 'immediate' });
        }
        hardResync();
        return;
      }

      if (hardResyncTimerRef.current !== null) {
        if (IS_WS_DEBUG) {
          console.info('[notifications] hard-resync-request', { reason, mode: 'throttled-skip' });
        }
        return;
      }

      const delayMs = HARD_RESYNC_THROTTLE_MS - elapsed;
      if (IS_WS_DEBUG) {
        console.info('[notifications] hard-resync-request', {
          reason,
          mode: 'throttled-schedule',
          delayMs,
        });
      }

      hardResyncTimerRef.current = window.setTimeout(() => {
        hardResyncTimerRef.current = null;
        hardResyncLastRunAtRef.current = Date.now();
        hardResync();
      }, delayMs);
    },
    [hardResync],
  );

  useEffect(() => {
    hardResyncRef.current = hardResync;
  }, [hardResync]);

  useEffect(() => {
    requestHardResyncRef.current = requestHardResync;
  }, [requestHardResync]);

  useEffect(() => {
    return () => {
      if (hardResyncTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(hardResyncTimerRef.current);
        hardResyncTimerRef.current = null;
      }
    };
  }, []);

  return {
    items,
    itemsRef,
    setItemsState,
    countersQuery,
    notificationsQuery,
    invalidateNotificationQueries,
    hardResync,
    hardResyncRef,
    requestHardResyncRef,
  };
};
