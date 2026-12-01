import type {
  NotificationCounters,
  NotificationEntity,
  NotificationStatus,
} from '../types/notifications.types';
import {
  COMMENT_MENTION_EVENT_KEY,
  EMPTY_COUNTERS,
  NON_NAVIGABLE_DELETION_EVENT_SUFFIXES,
} from '../constants/notification-dialog-config';
import {
  isNotificationHiddenStatus,
  sortNotificationEntities,
} from '../adapters/notification-dialog-adapter';

const isNotificationUnread = (notification: NotificationEntity): boolean => {
  return notification.status === 'unread';
};

const normalizeNotificationEventKey = (eventKey: string | null): string | null => {
  if (!eventKey) {
    return null;
  }

  const normalized = eventKey.trim().toLowerCase();
  return normalized.length > 0 ? normalized : null;
};

export const normalizeNotificationDialogItems = (items: NotificationEntity[]): NotificationEntity[] => {
  return sortNotificationEntities(items).filter((item) => !isNotificationHiddenStatus(item.status));
};

export const isNotificationReadActionRequired = (notification: NotificationEntity): boolean => {
  return isNotificationUnread(notification);
};

export const getNotificationReadTargetStatus = (
  notification: NotificationEntity,
): NotificationStatus => {
  return notification.type === 'info' ? 'read' : 'ack';
};

export const isNotificationDeletionEvent = (notification: NotificationEntity): boolean => {
  const eventKey = normalizeNotificationEventKey(notification.eventKey);
  if (!eventKey) {
    return false;
  }

  return NON_NAVIGABLE_DELETION_EVENT_SUFFIXES.some((suffix) => eventKey.endsWith(suffix));
};

export const isCommentMentionNotification = (notification: NotificationEntity): boolean => {
  return normalizeNotificationEventKey(notification.eventKey) === COMMENT_MENTION_EVENT_KEY;
};

export const canNavigateNotification = (notification: NotificationEntity): boolean => {
  if (notification.type === 'system') {
    return false;
  }

  if (isNotificationDeletionEvent(notification)) {
    return false;
  }

  return Boolean(notification.contextUrl?.trim());
};

export const isNotificationOpenActionAvailable = (notification: NotificationEntity): boolean => {
  return isNotificationReadActionRequired(notification) || canNavigateNotification(notification);
};

export const deriveNotificationCountersFromItems = (
  items: NotificationEntity[],
): NotificationCounters => {
  return items.reduce<NotificationCounters>(
    (acc, item) => {
      const weight = Math.max(1, item.aggregateCount);

      if (item.status === 'unread') {
        acc.unread += weight;
      }

      if (item.type === 'info') {
        acc.info += weight;
      } else if (item.type === 'action') {
        acc.action += weight;
      } else if (item.type === 'system') {
        acc.system += weight;
      }

      return acc;
    },
    { ...EMPTY_COUNTERS },
  );
};
