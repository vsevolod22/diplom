import type { NotificationEntity } from '../../../../../../src/features/notifications/types';
import {
  applyNotificationSocketMessage,
  isKnownNotificationSocketEvent,
} from '../../../../../../src/features/notifications/model/modules/notification-dialog/notification-dialog-socket-events';

const createNotification = (overrides: Partial<NotificationEntity>): NotificationEntity => ({
  id: 'notification-id',
  eventKey: null,
  type: 'info',
  priority: null,
  status: 'unread',
  title: 'Title',
  body: 'Body',
  aggregateCount: 1,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: null,
  contextUrl: null,
  targetCommentId: null,
  targetReplyToId: null,
  actorName: null,
  actorInitials: null,
  actorAvatarUrl: null,
  ...overrides,
});

describe('notification-dialog-socket-events', () => {
  it('handles notification.created by upserting adapted notification', () => {
    const currentItems = [
      createNotification({
        id: 'n-1',
        title: 'Existing',
      }),
    ];

    const result = applyNotificationSocketMessage(currentItems, {
      event: 'notification.created',
      payload: {
        id: 'n-2',
        eventKey: 'comment.reply',
        type: 'action',
        title: 'New',
        body: 'New body',
        status: 'unread',
        aggregateCount: 1,
        createdAt: '2025-01-02T00:00:00.000Z',
      },
    });

    expect(result.map((item) => item.id)).toEqual(['n-1', 'n-2']);
  });

  it('handles notification.updated with hidden status by removing item from list', () => {
    const currentItems = [
      createNotification({
        id: 'n-1',
        type: 'action',
        status: 'unread',
      }),
    ];

    const result = applyNotificationSocketMessage(currentItems, {
      event: 'notification.updated',
      payload: {
        id: 'n-1',
        status: 'archived',
      },
    });

    expect(result).toEqual([]);
  });

  it('returns original reference for unknown events', () => {
    const currentItems = [createNotification({ id: 'n-1' })];

    const result = applyNotificationSocketMessage(currentItems, {
      event: 'notification.unknown',
      payload: {
        id: 'n-2',
      },
    });

    expect(result).toBe(currentItems);
  });

  it('recognizes supported socket events', () => {
    expect(isKnownNotificationSocketEvent('notification.created')).toBe(true);
    expect(isKnownNotificationSocketEvent('notification.updated')).toBe(true);
    expect(isKnownNotificationSocketEvent('notification.deleted')).toBe(false);
  });
});
