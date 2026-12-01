import type { NotificationEntity } from '../types/notifications.types';
import {
  adaptNotificationEntity,
  extractNotificationEntityId,
  isNotificationHiddenStatus,
  mergeNotificationEntityWithPayload,
  upsertNotificationEntity,
} from '../adapters/notification-dialog-adapter';
import type { NotificationSocketMessage } from '../../modules/notification-dialog/use-notification-dialog-socket';

const KNOWN_NOTIFICATION_SOCKET_EVENTS = new Set<string>([
  'notification.created',
  'notification.updated',
]);

export const isKnownNotificationSocketEvent = (event: string): boolean => {
  return KNOWN_NOTIFICATION_SOCKET_EVENTS.has(event);
};

export const extractCreatedNotificationFromSocketMessage = (
  message: NotificationSocketMessage,
): NotificationEntity | null => {
  if (message.event !== 'notification.created') {
    return null;
  }

  const notification = adaptNotificationEntity(message.payload);
  if (!notification || isNotificationHiddenStatus(notification.status)) {
    return null;
  }

  return notification;
};

export const applyNotificationSocketMessage = (
  currentItems: NotificationEntity[],
  message: NotificationSocketMessage,
): NotificationEntity[] => {
  if (message.event === 'notification.created') {
    const notification = adaptNotificationEntity(message.payload);
    if (!notification) {
      return currentItems;
    }

    return upsertNotificationEntity(currentItems, notification);
  }

  if (message.event === 'notification.updated') {
    const notificationId = extractNotificationEntityId(message.payload);
    if (!notificationId) {
      return currentItems;
    }

    const currentItem = currentItems.find((item) => item.id === notificationId);
    if (!currentItem) {
      return currentItems;
    }

    const nextItem = mergeNotificationEntityWithPayload(currentItem, message.payload);
    return upsertNotificationEntity(currentItems, nextItem);
  }

  return currentItems;
};
