import type {
  NotificationEntity,
  NotificationGroupType,
  NotificationGroupsData,
} from '../types/notifications.types';
import {
  COLLAPSED_VISIBLE_COUNT,
  EXPANDED_VIEWPORT_COUNT,
  NOTIFICATION_GROUP_ORDER,
} from '../constants/notification-group-config';
import {
  NOTIFICATION_GROUP_BADGE_CLASS_NAMES,
  NOTIFICATION_GROUP_LABEL_KEYS,
} from '../constants/notification-group-config';

interface BuildNotificationGroupViewModelsOptions {
  groups: NotificationGroupsData;
  isReadActionPending: boolean;
  isArchiveNotificationPending: boolean;
  isClearAllPending: boolean;
  clearingGroupType: NotificationGroupType | null;
}

export interface NotificationGroupViewModel {
  type: NotificationGroupType;
  items: NotificationEntity[];
  isActionPending: boolean;
}

export const hasNotificationGroupItems = (groups: NotificationGroupsData): boolean =>
  NOTIFICATION_GROUP_ORDER.some((groupType) => groups[groupType].length > 0);

export const buildNotificationGroupViewModels = ({
  groups,
  isReadActionPending,
  isArchiveNotificationPending,
  isClearAllPending,
  clearingGroupType,
}: BuildNotificationGroupViewModelsOptions): NotificationGroupViewModel[] => {
  const hasGlobalPending = isReadActionPending || isArchiveNotificationPending || isClearAllPending;

  return NOTIFICATION_GROUP_ORDER.map((groupType) => ({
    type: groupType,
    items: groups[groupType],
    isActionPending: hasGlobalPending || clearingGroupType === groupType,
  }));
};

export const resolveNotificationGroupToggleMeta = (itemsLength: number) => ({
  hiddenLoadedCount: Math.max(itemsLength - COLLAPSED_VISIBLE_COUNT, 0),
  isToggleDisabled: itemsLength <= COLLAPSED_VISIBLE_COUNT,
});

export const splitNotificationGroupItems = (items: NotificationEntity[]) => ({
  visibleItems: items.slice(0, COLLAPSED_VISIBLE_COUNT),
  overflowItems: items.slice(COLLAPSED_VISIBLE_COUNT),
});

export const shouldUseNotificationGroupScrollableViewport = (
  itemsLength: number,
  isExpandedOrClosing: boolean,
): boolean => isExpandedOrClosing && itemsLength > EXPANDED_VIEWPORT_COUNT;

export const getNotificationGroupLabelKey = (type: NotificationGroupType): string =>
  NOTIFICATION_GROUP_LABEL_KEYS[type];

export const getNotificationGroupBadgeClassName = (type: NotificationGroupType): string =>
  NOTIFICATION_GROUP_BADGE_CLASS_NAMES[type];
