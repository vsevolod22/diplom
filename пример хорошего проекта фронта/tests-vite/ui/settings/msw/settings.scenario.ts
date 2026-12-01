import type { SettingItemDTO } from '../../../../src/shared/api/kubb/types';

const cloneSetting = (setting: SettingItemDTO): SettingItemDTO => ({ ...setting });

const createSettingsFixture = (): SettingItemDTO[] => [
  { id: 'setting-comments', group_key: 'comments', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: 'setting-meetings', group_key: 'meetings_changes', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: 'setting-projects', group_key: 'projects_changes', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: 'setting-platform', group_key: 'platform_updates', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: 'setting-summary', group_key: 'meeting_summary', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: 'setting-tasks', group_key: 'tasks', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: 'setting-projects-meetings', group_key: 'projects_meetings', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: 'setting-roles', group_key: 'roles_access', event_key: null, channel: 'ws', mode: 'center_only' },
  { id: 'setting-system', group_key: 'system', event_key: null, channel: 'ws', mode: 'center_only' },
];

let notificationSettingsState: SettingItemDTO[] = createSettingsFixture();

export const getNotificationSettingsScenario = (): SettingItemDTO[] => notificationSettingsState.map(cloneSetting);

export const resetSettingsScenario = () => {
  notificationSettingsState = createSettingsFixture();
};

export const updateNotificationSettingsScenario = (
  items: Array<Pick<SettingItemDTO, 'group_key' | 'channel' | 'mode'>>,
): SettingItemDTO[] => {
  notificationSettingsState = notificationSettingsState.map((setting) => {
    const matchedItem = items.find(
      (item) => item.group_key === setting.group_key && item.channel === setting.channel,
    );

    if (!matchedItem) {
      return setting;
    }

    return {
      ...setting,
      mode: matchedItem.mode,
    };
  });

  return getNotificationSettingsScenario();
};
