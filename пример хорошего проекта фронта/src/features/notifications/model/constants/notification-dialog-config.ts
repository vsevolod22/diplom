import type { NotificationCounters } from '../types/notifications.types';

export const EMPTY_COUNTERS: NotificationCounters = {
  unread: 0,
  system: 0,
  action: 0,
  info: 0,
};

export const NON_NAVIGABLE_DELETION_EVENT_SUFFIXES = ['.deleted', '.member_removed'] as const;
export const COMMENT_MENTION_EVENT_KEY = 'comment.mention';
