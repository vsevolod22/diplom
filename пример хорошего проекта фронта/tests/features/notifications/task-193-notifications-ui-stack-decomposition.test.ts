import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string) =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

describe('TASK-193 notifications UI stack decomposition', () => {
  it('moves notification dialog/list/group/item props contracts from TSX into model/types', () => {
    const notificationList = readSource('src/features/notifications/NotificationList.tsx');
    const notificationGroup = readSource('src/features/notifications/NotificationGroup.tsx');
    const notificationItem = readSource('src/features/notifications/NotificationItem.tsx');
    const notificationUiTypes = readSource('src/features/notifications/model/types/notification-dialog-ui.types.ts');

    expect(notificationList).toContain("import type { NotificationListProps } from './model/types/notification-dialog-ui.types';");
    expect(notificationGroup).toContain(
      "import type { NotificationItemGroupProps } from './model/types/notification-dialog-ui.types';",
    );
    expect(notificationItem).toContain("import type { NotificationItemProps } from './model/types/notification-dialog-ui.types';");

    expect(notificationList).not.toContain('interface NotificationListProps');
    expect(notificationGroup).not.toContain('interface NotificationItemGroupProps');
    expect(notificationItem).not.toContain('interface NotificationItemProps');

    expect(notificationUiTypes).toContain('export interface NotificationListProps');
    expect(notificationUiTypes).toContain('export interface NotificationItemGroupProps');
    expect(notificationUiTypes).toContain('export interface NotificationItemProps');
  });

  it('extracts settings-notifications UI props to model types and keeps TSX files interface-free', () => {
    const settingsCategory = readSource(
      'src/features/notifications/modules/settings-notifications/ui/SettingsNotificationCategory.tsx',
    );
    const settingsRow = readSource(
      'src/features/notifications/modules/settings-notifications/ui/SettingsNotificationRow.tsx',
    );
    const settingsBadge = readSource(
      'src/features/notifications/modules/settings-notifications/ui/SettingsNotificationBadge.tsx',
    );
    const settingsMuteCard = readSource(
      'src/features/notifications/modules/settings-notifications/ui/SettingsMuteInfoCard.tsx',
    );
    const settingsSkeleton = readSource(
      'src/features/notifications/modules/settings-notifications/ui/SettingsNotificationsSkeleton.tsx',
    );
    const settingsUiTypes = readSource(
      'src/features/notifications/modules/settings-notifications/model/settings-notifications-ui.types.ts',
    );

    expect(settingsCategory).toContain(
      "import type { SettingsNotificationCategoryProps } from '../model/settings-notifications-ui.types';",
    );
    expect(settingsRow).toContain(
      "import type { SettingsNotificationRowProps } from '../model/settings-notifications-ui.types';",
    );
    expect(settingsBadge).toContain(
      "import type { SettingsNotificationBadgeProps } from '../model/settings-notifications-ui.types';",
    );
    expect(settingsMuteCard).toContain(
      "import type { SettingsMuteInfoCardProps } from '../model/settings-notifications-ui.types';",
    );
    expect(settingsSkeleton).toContain(
      "import type { SettingsNotificationGroupSkeletonProps } from '../model/settings-notifications-ui.types';",
    );

    expect(settingsCategory).not.toContain('interface SettingsNotificationCategoryProps');
    expect(settingsRow).not.toContain('interface SettingsNotificationRowProps');
    expect(settingsBadge).not.toContain('interface SettingsNotificationBadgeProps');
    expect(settingsMuteCard).not.toContain('interface SettingsMuteInfoCardProps');
    expect(settingsSkeleton).not.toContain('({ rows }: { rows: number })');

    expect(settingsUiTypes).toContain('export interface SettingsNotificationCategoryProps');
    expect(settingsUiTypes).toContain('export interface SettingsNotificationRowProps');
    expect(settingsUiTypes).toContain('export interface SettingsNotificationBadgeProps');
    expect(settingsUiTypes).toContain('export interface SettingsMuteInfoCardProps');
    expect(settingsUiTypes).toContain('export interface SettingsNotificationGroupSkeletonProps');
  });
});
