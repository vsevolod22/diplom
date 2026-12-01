export type SettingsNotificationTone = 'informational' | 'attention' | 'system';
export type SettingsNotificationCategoryId = 'informational' | 'important' | 'system';
export type SettingsNotificationItemId =
  | 'comments'
  | 'meetings'
  | 'projects'
  | 'platform_updates'
  | 'meeting_summary_generation'
  | 'todo_list'
  | 'projects_meetings'
  | 'roles_access';
export type SettingsNotificationItemsState = Partial<Record<SettingsNotificationItemId, boolean>>;
export type SettingsNotificationsUiState = Record<SettingsNotificationCategoryId, SettingsNotificationItemsState>;

export interface SettingsNotificationItemDefinition {
  id: SettingsNotificationItemId;
  titleKey: string;
  descriptionKey: string;
  defaultEnabled: boolean;
}

export interface SettingsNotificationCategoryDefinition {
  id: SettingsNotificationCategoryId;
  tone: SettingsNotificationTone;
  badgeKey: string;
  titleKey: string;
  descriptionKey: string;
  canToggle: boolean;
  defaultEnabled: boolean;
  items: readonly SettingsNotificationItemDefinition[];
}
