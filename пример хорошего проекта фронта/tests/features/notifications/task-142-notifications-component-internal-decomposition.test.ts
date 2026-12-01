import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const notificationListPath = path.resolve(repoRoot, 'src/features/notifications/NotificationList.tsx');
const notificationGroupPath = path.resolve(repoRoot, 'src/features/notifications/NotificationGroup.tsx');
const componentHelpersPath = path.resolve(
  repoRoot,
  'src/features/notifications/model/modules/notification-component/notification-component-helpers.ts',
);

describe('TASK-142 notifications component internal decomposition', () => {
  it('extracts reusable notification component helpers into model/modules', () => {
    const helpersSource = fs.readFileSync(componentHelpersPath, 'utf8');

    expect(helpersSource).toContain('export const hasNotificationGroupItems =');
    expect(helpersSource).toContain('export const buildNotificationGroupViewModels =');
    expect(helpersSource).toContain('export const resolveNotificationGroupToggleMeta =');
    expect(helpersSource).toContain('export const splitNotificationGroupItems =');
    expect(helpersSource).toContain('export const shouldUseNotificationGroupScrollableViewport =');
    expect(helpersSource).toContain('export const getNotificationGroupLabelKey =');
    expect(helpersSource).toContain('export const getNotificationGroupBadgeClassName =');
  });

  it('removes local duplicates from NotificationList and delegates group rendering to helpers', () => {
    const notificationListSource = fs.readFileSync(notificationListPath, 'utf8');

    expect(notificationListSource).toContain(
      "from './model/modules/notification-component/notification-component-helpers';",
    );
    expect(notificationListSource).toContain('hasNotificationGroupItems(groups)');
    expect(notificationListSource).toContain('buildNotificationGroupViewModels({');
    expect(notificationListSource).toContain('groupViewModels.map(({ type, items, isActionPending }) =>');

    expect(notificationListSource).not.toContain('const importantItems = groups.important;');
    expect(notificationListSource).not.toContain('const systemItems = groups.system;');
    expect(notificationListSource).not.toContain('const infoItems = groups.info;');
    expect(notificationListSource).not.toContain("clearingGroupType === 'important'");
    expect(notificationListSource).not.toContain("clearingGroupType === 'info'");
    expect(notificationListSource).not.toContain("clearingGroupType === 'system'");
  });

  it('delegates NotificationGroup toggle, slicing and badge metadata to helper module', () => {
    const notificationGroupSource = fs.readFileSync(notificationGroupPath, 'utf8');

    expect(notificationGroupSource).toContain(
      "from './model/modules/notification-component/notification-component-helpers';",
    );
    expect(notificationGroupSource).toContain('resolveNotificationGroupToggleMeta(itemsLength)');
    expect(notificationGroupSource).toContain('splitNotificationGroupItems(items)');
    expect(notificationGroupSource).toContain(
      'shouldUseNotificationGroupScrollableViewport(',
    );
    expect(notificationGroupSource).toContain('getNotificationGroupBadgeClassName(type)');
    expect(notificationGroupSource).toContain('getNotificationGroupLabelKey(type)');

    expect(notificationGroupSource).not.toContain('const COLLAPSED_VISIBLE_COUNT = 3;');
    expect(notificationGroupSource).not.toContain('const EXPANDED_VIEWPORT_COUNT = 5;');
    expect(notificationGroupSource).not.toContain('type === \'important\' ?');
    expect(notificationGroupSource).not.toContain('.slice(0, COLLAPSED_VISIBLE_COUNT)');
  });
});
