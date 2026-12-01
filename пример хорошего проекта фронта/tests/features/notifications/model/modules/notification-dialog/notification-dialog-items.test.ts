import type { NotificationEntity } from '../../../../../../src/features/notifications/types';
import {
  canNavigateNotification,
  isCommentMentionNotification,
  deriveNotificationCountersFromItems,
  getNotificationReadTargetStatus,
  isNotificationDeletionEvent,
  isNotificationOpenActionAvailable,
  isNotificationReadActionRequired,
  normalizeNotificationDialogItems,
} from '../../../../../../src/features/notifications/model/modules/notification-dialog/notification-dialog-items';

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

describe('notification-dialog-items', () => {
  it('normalizes dialog items by removing hidden statuses and preserving sorted order', () => {
    const items = [
      createNotification({
        id: 'b',
        type: 'action',
        priority: 2,
        createdAt: '2025-01-02T00:00:00.000Z',
      }),
      createNotification({
        id: 'c',
        status: 'archived',
        priority: 0,
        createdAt: '2025-01-03T00:00:00.000Z',
      }),
      createNotification({
        id: 'a',
        type: 'system',
        priority: 1,
        createdAt: '2025-01-01T00:00:00.000Z',
      }),
    ];

    const result = normalizeNotificationDialogItems(items);

    expect(result.map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('derives local counters using aggregateCount as weight', () => {
    const items = [
      createNotification({
        id: 'info-unread',
        type: 'info',
        status: 'unread',
        aggregateCount: 2,
      }),
      createNotification({
        id: 'action-ack',
        type: 'action',
        status: 'ack',
        aggregateCount: 3,
      }),
      createNotification({
        id: 'system-unread',
        type: 'system',
        status: 'unread',
        aggregateCount: 1,
      }),
    ];

    expect(deriveNotificationCountersFromItems(items)).toEqual({
      unread: 3,
      system: 1,
      action: 3,
      info: 2,
    });
  });

  it('uses read/ack rules based on notification type and current status', () => {
    const infoUnread = createNotification({ type: 'info', status: 'unread' });
    const infoRead = createNotification({ type: 'info', status: 'read' });
    const actionUnread = createNotification({ type: 'action', status: 'unread' });
    const actionAck = createNotification({ type: 'action', status: 'ack' });

    expect(isNotificationReadActionRequired(infoUnread)).toBe(true);
    expect(isNotificationReadActionRequired(infoRead)).toBe(false);
    expect(isNotificationReadActionRequired(actionUnread)).toBe(true);
    expect(isNotificationReadActionRequired(actionAck)).toBe(false);

    expect(getNotificationReadTargetStatus(infoUnread)).toBe('read');
    expect(getNotificationReadTargetStatus(actionUnread)).toBe('ack');
  });

  it('allows one-click navigation for ordinary notifications and blocks deletions/system', () => {
    const infoUnread = createNotification({ type: 'info', status: 'unread', contextUrl: '/meetings' });
    const infoRead = createNotification({ type: 'info', status: 'read', contextUrl: '/meetings' });
    const actionUnread = createNotification({
      type: 'action',
      status: 'unread',
      contextUrl: '/projects',
      eventKey: 'comment.mention',
    });
    const actionAck = createNotification({ type: 'action', status: 'ack', contextUrl: '/projects' });
    const systemAck = createNotification({ type: 'system', status: 'ack', contextUrl: '/settings' });
    const deletedUnread = createNotification({
      type: 'info',
      status: 'unread',
      eventKey: 'comment.deleted',
      contextUrl: '/meetings/42',
    });
    const memberRemovedAck = createNotification({
      type: 'action',
      status: 'ack',
      eventKey: 'project.member_removed',
      contextUrl: '/projects/42',
    });
    const infoReadWithoutContext = createNotification({ type: 'info', status: 'read', contextUrl: null });

    expect(canNavigateNotification(infoUnread)).toBe(true);
    expect(canNavigateNotification(infoRead)).toBe(true);
    expect(canNavigateNotification(actionUnread)).toBe(true);
    expect(canNavigateNotification(actionAck)).toBe(true);
    expect(canNavigateNotification(systemAck)).toBe(false);
    expect(canNavigateNotification(deletedUnread)).toBe(false);
    expect(canNavigateNotification(memberRemovedAck)).toBe(false);
    expect(canNavigateNotification(infoReadWithoutContext)).toBe(false);
    expect(isNotificationDeletionEvent(deletedUnread)).toBe(true);
    expect(isNotificationDeletionEvent(memberRemovedAck)).toBe(true);

    expect(isNotificationOpenActionAvailable(infoUnread)).toBe(true);
    expect(isNotificationOpenActionAvailable(infoRead)).toBe(true);
    expect(isNotificationOpenActionAvailable(actionUnread)).toBe(true);
    expect(isNotificationOpenActionAvailable(systemAck)).toBe(false);
    expect(isNotificationOpenActionAvailable(deletedUnread)).toBe(true);
    expect(isNotificationOpenActionAvailable(memberRemovedAck)).toBe(false);
    expect(isNotificationOpenActionAvailable(infoReadWithoutContext)).toBe(false);
  });

  it('recognizes comment mention notifications by eventKey only', () => {
    const mention = createNotification({
      type: 'action',
      status: 'ack',
      eventKey: 'comment.mention',
      contextUrl: '/meetings/42',
    });
    const other = createNotification({
      type: 'action',
      status: 'ack',
      eventKey: 'comment.created',
      contextUrl: '/meetings/42',
    });

    expect(isCommentMentionNotification(mention)).toBe(true);
    expect(isCommentMentionNotification(other)).toBe(false);
  });
});
