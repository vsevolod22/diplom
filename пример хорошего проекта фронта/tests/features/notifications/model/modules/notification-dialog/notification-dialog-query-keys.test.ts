import {
  isNotificationCountersQueryKey,
  isNotificationsListQueryKey,
} from '@/features/notifications/model/modules/notification-dialog/notification-dialog-query-keys';
import { createGetQueryKey } from '@/shared/api/query-key-utils';

describe('notification-dialog-query-keys', () => {
  it('matches notifications list query keys', () => {
    expect(isNotificationsListQueryKey(createGetQueryKey('/api/v1/notifications/', { query: { limit: 20 } }))).toBe(true);
    expect(isNotificationsListQueryKey(createGetQueryKey('/api/v1/notifications/counters/'))).toBe(false);
    expect(isNotificationsListQueryKey(['post', '/api/v1/notifications/'])).toBe(false);
  });

  it('matches notification counters query keys', () => {
    expect(isNotificationCountersQueryKey(createGetQueryKey('/api/v1/notifications/counters/'))).toBe(true);
    expect(isNotificationCountersQueryKey(createGetQueryKey('/api/v1/notifications/'))).toBe(false);
    expect(isNotificationCountersQueryKey(['patch', '/api/v1/notifications/counters/'])).toBe(false);
  });
});
