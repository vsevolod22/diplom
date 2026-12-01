import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const dialogHookPath = path.resolve(repoRoot, 'src/features/notifications/model/use-notification-dialog.ts');
const dialogItemsModulePath = path.resolve(
  repoRoot,
  'src/features/notifications/model/modules/notification-dialog/notification-dialog-items.ts',
);
const dialogNavigationModulePath = path.resolve(
  repoRoot,
  'src/features/notifications/model/modules/notification-dialog/notification-dialog-navigation.ts',
);
const dialogQueryKeysModulePath = path.resolve(
  repoRoot,
  'src/features/notifications/model/modules/notification-dialog/notification-dialog-query-keys.ts',
);
const dialogSocketEventsModulePath = path.resolve(
  repoRoot,
  'src/features/notifications/model/modules/notification-dialog/notification-dialog-socket-events.ts',
);

describe('TASK-085 notifications internal decomposition contracts', () => {
  it('use-notification-dialog delegates helper logic to notification-dialog modules', () => {
    const source = fs.readFileSync(dialogHookPath, 'utf8');

    expect(source).toContain("from './modules/notification-dialog/notification-dialog-items';");
    expect(source).toContain("from './modules/notification-dialog/notification-dialog-navigation';");
    expect(source).toContain("from './modules/notification-dialog/notification-dialog-query-keys';");
    expect(source).toContain("from './modules/notification-dialog/notification-dialog-socket-events';");

    expect(source).not.toContain('const isNotificationsListQueryKey =');
    expect(source).not.toContain('const isNotificationCountersQueryKey =');
    expect(source).not.toContain('const deriveLocalCountersFromItems =');
    expect(source).not.toContain('const navigateToContext =');
    expect(source).not.toContain('const isNotificationReadActionRequired =');
  });

  it('notification-dialog modules expose centralized helpers used by dialog hook', () => {
    const itemsSource = fs.readFileSync(dialogItemsModulePath, 'utf8');
    const navigationSource = fs.readFileSync(dialogNavigationModulePath, 'utf8');
    const queryKeysSource = fs.readFileSync(dialogQueryKeysModulePath, 'utf8');
    const socketEventsSource = fs.readFileSync(dialogSocketEventsModulePath, 'utf8');

    expect(itemsSource).toContain('export const normalizeNotificationDialogItems');
    expect(itemsSource).toContain('export const deriveNotificationCountersFromItems');
    expect(itemsSource).toContain('export const isNotificationReadActionRequired');
    expect(navigationSource).toContain('export const navigateToNotificationContext');
    expect(queryKeysSource).toContain('export const isNotificationsListQueryKey');
    expect(queryKeysSource).toContain('export const isNotificationCountersQueryKey');
    expect(socketEventsSource).toContain('export const applyNotificationSocketMessage');
    expect(socketEventsSource).toContain('export const isKnownNotificationSocketEvent');
  });
});
