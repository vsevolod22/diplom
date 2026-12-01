import {
  buildNotificationGroupViewModels,
  getNotificationGroupBadgeClassName,
  getNotificationGroupLabelKey,
  hasNotificationGroupItems,
  resolveNotificationGroupToggleMeta,
  shouldUseNotificationGroupScrollableViewport,
  splitNotificationGroupItems,
} from '@/features/notifications/model/modules/notification-component/notification-component-helpers';
import type { NotificationEntity, NotificationGroupsData } from '@/features/notifications/types';

const createNotification = (id: string): NotificationEntity => ({
  id,
  eventKey: null,
  type: 'info',
  priority: null,
  status: 'unread',
  title: `notification-${id}`,
  body: `body-${id}`,
  aggregateCount: 1,
  createdAt: '2026-03-02T00:00:00.000Z',
  updatedAt: null,
  contextUrl: '/notifications',
  targetCommentId: null,
  targetReplyToId: null,
  actorName: null,
  actorInitials: null,
  actorAvatarUrl: null,
});

const createGroups = (overrides: Partial<NotificationGroupsData> = {}): NotificationGroupsData => ({
  important: [],
  info: [],
  system: [],
  ...overrides,
});

describe('notification component helpers', () => {
  it('detects when at least one notifications group has items', () => {
    expect(hasNotificationGroupItems(createGroups())).toBe(false);
    expect(
      hasNotificationGroupItems(createGroups({ important: [createNotification('important-1')] })),
    ).toBe(true);
  });

  it('builds notification group view models in stable order and resolves pending flags', () => {
    const groups = createGroups({
      important: [createNotification('important-1')],
      info: [createNotification('info-1')],
      system: [createNotification('system-1')],
    });

    const result = buildNotificationGroupViewModels({
      groups,
      isReadActionPending: false,
      isArchiveNotificationPending: false,
      isClearAllPending: false,
      clearingGroupType: 'system',
    });

    expect(result.map(({ type }) => type)).toEqual(['important', 'info', 'system']);
    expect(result.map(({ isActionPending }) => isActionPending)).toEqual([false, false, true]);
  });

  it('resolves toggle and viewport meta for collapsed and expanded notification groups', () => {
    expect(resolveNotificationGroupToggleMeta(2)).toEqual({
      hiddenLoadedCount: 0,
      isToggleDisabled: true,
    });
    expect(resolveNotificationGroupToggleMeta(7)).toEqual({
      hiddenLoadedCount: 4,
      isToggleDisabled: false,
    });

    expect(shouldUseNotificationGroupScrollableViewport(6, true)).toBe(true);
    expect(shouldUseNotificationGroupScrollableViewport(6, false)).toBe(false);
    expect(shouldUseNotificationGroupScrollableViewport(5, true)).toBe(false);
  });

  it('splits notifications into visible and overflow buckets', () => {
    const notifications = [
      createNotification('n1'),
      createNotification('n2'),
      createNotification('n3'),
      createNotification('n4'),
      createNotification('n5'),
    ];

    const result = splitNotificationGroupItems(notifications);

    expect(result.visibleItems.map((item) => item.id)).toEqual(['n1', 'n2', 'n3']);
    expect(result.overflowItems.map((item) => item.id)).toEqual(['n4', 'n5']);
  });

  it('returns consistent badge classes and translation keys per group type', () => {
    expect(getNotificationGroupLabelKey('important')).toBe('group.important');
    expect(getNotificationGroupLabelKey('info')).toBe('group.info');
    expect(getNotificationGroupLabelKey('system')).toBe('group.system');

    expect(getNotificationGroupBadgeClassName('important')).toBe('border-yellow-400');
    expect(getNotificationGroupBadgeClassName('info')).toBe('border-primary');
    expect(getNotificationGroupBadgeClassName('system')).toBe('border-red-400');
  });
});
