import type { NotificationGroupType } from '../types/notifications.types';

export const COLLAPSED_VISIBLE_COUNT = 3;
export const EXPANDED_VIEWPORT_COUNT = 5;
export const NOTIFICATION_GROUP_ORDER: NotificationGroupType[] = ['important', 'info', 'system'];
export const NOTIFICATION_GROUP_LABEL_KEYS: Record<NotificationGroupType, string> = {
  important: 'group.important',
  system: 'group.system',
  info: 'group.info',
};
export const NOTIFICATION_GROUP_BADGE_CLASS_NAMES: Record<NotificationGroupType, string> = {
  important: 'border-yellow-400',
  system: 'border-red-400',
  info: 'border-primary',
};
