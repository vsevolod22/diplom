import type {
  SettingItemDTO,
  SettingUpdateRequestDTO,
} from '@/shared/api/kubb/types';
import { SETTINGS_NOTIFICATION_CATEGORIES } from '@/features/notifications/model/constants/settings-notification-groups';
import type {
  SettingsNotificationCategoryId,
  SettingsNotificationItemId,
  SettingsNotificationsUiState,
} from '@/features/notifications/model/types/settings-notifications.types';

export type NotificationSettingsToggleAction =
  | { type: 'item'; itemId: SettingsNotificationItemId; checked: boolean }
  | { type: 'group'; groupId: SettingsNotificationCategoryId; checked: boolean };

const ITEM_TO_GROUP_KEY: Partial<Record<SettingsNotificationItemId, string>> = {
  comments: 'comments',
  meetings: 'meetings_changes',
  projects: 'projects_changes',
  platform_updates: 'platform_updates',
  meeting_summary_generation: 'meeting_summary',
  todo_list: 'tasks',
  projects_meetings: 'projects_meetings',
  roles_access: 'roles_access',
};

const normalizeGroupKey = (groupKey: string): string => groupKey.trim().toLowerCase();

const isModeEnabled = (mode: SettingItemDTO['mode']): boolean => mode !== 'off';

const isSystemGroup = (groupKey: string): boolean => normalizeGroupKey(groupKey) === 'system';

const getMappedGroupKey = (itemId: SettingsNotificationItemId): string | null => {
  return ITEM_TO_GROUP_KEY[itemId] ?? null;
};

const getSettingsGroupKeySet = (settings: SettingItemDTO[]): Set<string> => {
  const groupKeys = settings
    .filter((setting) => setting.event_key === null)
    .map((setting) => normalizeGroupKey(setting.group_key));

  return new Set(groupKeys);
};

const getGroupCheckedFromApiSettings = (
  settings: SettingItemDTO[],
  groupKey: string,
  fallbackValue: boolean,
): boolean => {
  const normalizedGroupKey = normalizeGroupKey(groupKey);
  const settingsByGroup = settings.filter(
    (setting) => normalizeGroupKey(setting.group_key) === normalizedGroupKey && setting.event_key === null,
  );

  if (settingsByGroup.length === 0) {
    return fallbackValue;
  }

  return settingsByGroup.some((setting) => isModeEnabled(setting.mode));
};

export const isItemApiBacked = (
  itemId: SettingsNotificationItemId,
  settings: SettingItemDTO[],
): boolean => {
  const mappedGroupKey = getMappedGroupKey(itemId);
  if (!mappedGroupKey) {
    return false;
  }

  const groupKeySet = getSettingsGroupKeySet(settings);
  return groupKeySet.has(normalizeGroupKey(mappedGroupKey));
};

export const isItemToggleable = (
  itemId: SettingsNotificationItemId,
  settings: SettingItemDTO[],
): boolean => {
  const mappedGroupKey = getMappedGroupKey(itemId);
  if (!mappedGroupKey || isSystemGroup(mappedGroupKey)) {
    return false;
  }

  return isItemApiBacked(itemId, settings);
};

export const getApiBackedItemIdsForGroup = (
  groupId: SettingsNotificationCategoryId,
  settings: SettingItemDTO[],
): readonly SettingsNotificationItemId[] => {
  const groupDefinition = SETTINGS_NOTIFICATION_CATEGORIES.find((group) => group.id === groupId);
  if (!groupDefinition) {
    return [];
  }

  return groupDefinition.items
    .map((item) => item.id)
    .filter((itemId) => isItemApiBacked(itemId, settings));
};

export const isGroupToggleable = (
  groupId: SettingsNotificationCategoryId,
  settings: SettingItemDTO[],
): boolean => {
  if (groupId === 'system') {
    return false;
  }

  const apiBackedItemIds = getApiBackedItemIdsForGroup(groupId, settings);
  if (apiBackedItemIds.length === 0) {
    return false;
  }

  return apiBackedItemIds.some((itemId) => isItemToggleable(itemId, settings));
};

export const deriveUiStateFromApiSettings = (settings: SettingItemDTO[]): SettingsNotificationsUiState => {
  return SETTINGS_NOTIFICATION_CATEGORIES.reduce<SettingsNotificationsUiState>((groupsState, group) => {
    groupsState[group.id] = group.items.reduce<SettingsNotificationsUiState[SettingsNotificationCategoryId]>(
      (itemsState, item) => {
        const mappedGroupKey = getMappedGroupKey(item.id);
        const checked = mappedGroupKey
          ? getGroupCheckedFromApiSettings(settings, mappedGroupKey, item.defaultEnabled)
          : item.defaultEnabled;

        itemsState[item.id] = checked;
        return itemsState;
      },
      {},
    );

    return groupsState;
  }, {} as SettingsNotificationsUiState);
};

const getModeFromChecked = (checked: boolean): SettingItemDTO['mode'] => {
  return checked ? 'center_only' : 'off';
};

const applyModeByGroupKey = (
  settings: SettingItemDTO[],
  groupKeys: readonly string[],
  checked: boolean,
): SettingItemDTO[] => {
  if (groupKeys.length === 0) {
    return settings;
  }

  const targetGroupKeys = new Set(groupKeys.map((groupKey) => normalizeGroupKey(groupKey)));
  const nextMode = getModeFromChecked(checked);
  let hasChanges = false;

  const nextSettings = settings.map((setting) => {
    if (setting.event_key !== null) {
      return setting;
    }

    const normalizedGroupKey = normalizeGroupKey(setting.group_key);
    if (!targetGroupKeys.has(normalizedGroupKey) || isSystemGroup(normalizedGroupKey)) {
      return setting;
    }

    if (setting.mode === nextMode) {
      return setting;
    }

    hasChanges = true;
    return {
      ...setting,
      mode: nextMode,
    };
  });

  return hasChanges ? nextSettings : settings;
};

export const applyUiToggleToApiSettings = (
  settings: SettingItemDTO[],
  action: NotificationSettingsToggleAction,
): SettingItemDTO[] => {
  if (action.type === 'item') {
    const mappedGroupKey = getMappedGroupKey(action.itemId);
    if (!mappedGroupKey || isSystemGroup(mappedGroupKey)) {
      return settings;
    }

    return applyModeByGroupKey(settings, [mappedGroupKey], action.checked);
  }

  const groupDefinition = SETTINGS_NOTIFICATION_CATEGORIES.find((group) => group.id === action.groupId);
  if (!groupDefinition) {
    return settings;
  }

  const groupKeys = Array.from(
    new Set(
      groupDefinition.items
        .map((item) => getMappedGroupKey(item.id))
        .filter((groupKey): groupKey is string => typeof groupKey === 'string' && groupKey.length > 0)
        .filter((groupKey) => !isSystemGroup(groupKey)),
    ),
  );

  return applyModeByGroupKey(settings, groupKeys, action.checked);
};

export const buildPutPayload = (settings: SettingItemDTO[]): SettingUpdateRequestDTO[] => {
  return settings.map((setting) => ({
    group_key: setting.group_key,
    channel: setting.channel,
    mode: setting.mode,
  }));
};
