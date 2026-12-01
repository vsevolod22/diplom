import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../../../');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-086 notifications integration contracts', () => {
  it('layout header keeps notifications entrypoint on dashboard shell', () => {
    const layoutHeader = readSource('src/app/providers/layout/LayoutHeader/LayoutHeader.tsx');

    expect(layoutHeader.source).toContain("import { NotificationDialog } from '@/features/notifications';");
    expect(layoutHeader.source).toContain('<NotificationDialog />');
    expect(layoutHeader.source).toContain('<Link to="/settings"');
  });

  it('notification dialog keeps popover/actions/settings deep-link contracts', () => {
    const dialog = readSource('src/features/notifications/NotificationDialog.tsx');

    expect(dialog.source).toContain("import { useNotificationDialog } from './model/use-notification-dialog';");
    expect(dialog.source).toContain("import { NotificationList } from './NotificationList';");
    expect(dialog.source).toContain('const [isOpen, setIsOpen] = useState(false);');
    expect(dialog.source).toContain('const hasRedirected = await handleOpenNotification(notification);');
    expect(dialog.source).toContain('if (hasRedirected) {');
    expect(dialog.source).toContain("navigate({ pathname: '/settings', hash: '#notifications' });");
    expect(dialog.source).toContain('<Popover open={isOpen} onOpenChange={setIsOpen}>');
    expect(dialog.source).toContain('max-h-[min(42rem,var(--radix-popover-content-available-height))]');
    expect(dialog.source).toContain('<NotificationList');
    expect(dialog.source).toContain('disabled={isClearAllPending || clearingGroupType !== null}');
  });

  it('notification dialog model keeps post-S1/S2 integration invariants', () => {
    const dialogModel = readSource('src/features/notifications/model/use-notification-dialog.ts');
    const dialogSocketRuntime = readSource(
      'src/features/notifications/model/modules/notification-dialog/use-notification-dialog-socket.ts',
    );

    expect(dialogModel.source).toContain("import { useAuthStore } from '@/features/auth';");
    expect(dialogModel.source).toContain('useNotificationsQuery,');
    expect(dialogModel.source).toContain("from './api/use-notifications-query';");
    expect(dialogModel.source).toContain("import { useNotificationCountersQuery } from './api/use-notification-counters-query';");
    expect(dialogModel.source).toContain("from './notifications-websocket.service';");
    expect(dialogModel.source).toContain(
      "from './modules/notification-dialog/use-notification-dialog-socket';",
    );

    expect(dialogModel.source).toContain("from './modules/notification-dialog/notification-dialog-items';");
    expect(dialogModel.source).toContain("from './modules/notification-dialog/notification-dialog-navigation';");
    expect(dialogModel.source).toContain("from './modules/notification-dialog/notification-dialog-query-keys';");
    expect(dialogModel.source).toContain("from './modules/notification-dialog/notification-dialog-socket-events';");

    expect(dialogModel.source).toContain('const HARD_RESYNC_THROTTLE_MS = 4_000;');
    expect(dialogModel.source).toContain("requestHardResyncRef.current('reconnect');");
    expect(dialogModel.source).toContain('useNotificationDialogSocket({');
    expect(dialogModel.source).toContain('const canNavigate = canNavigateNotification(notification);');
    expect(dialogModel.source).toContain('return navigateToNotificationContext(navigate, notification.contextUrl, {');
    expect(dialogModel.source).toContain('targetCommentId: notification.targetCommentId,');
    expect(dialogModel.source).toContain('targetReplyToId: notification.targetReplyToId,');
    expect(dialogModel.source).toContain('isNotificationReadActionRequired(notification)');
    expect(dialogModel.source).toContain('getNotificationReadTargetStatus(notification)');
    expect(dialogModel.source).toContain('const counters = countersQuery.data ?? localCounters;');
    expect(dialogModel.source).toContain('const hasIndicator = counters.unread > 0 || localCounters.unread > 0;');

    expect(dialogSocketRuntime.source).toContain("import { useEvent, useWebSocket } from '@/shared/hooks';");
    expect(dialogSocketRuntime.source).toContain('const RECONNECT_RESYNC_MIN_DOWNTIME_MS = 8_000;');
    expect(dialogSocketRuntime.source).toContain('const RECONNECT_RESYNC_COOLDOWN_MS = 30_000;');
    expect(dialogSocketRuntime.source).toContain('const { open, close } = useWebSocket(resolveNotificationsWsUrl, {');
    expect(dialogSocketRuntime.source).toContain('retry: NOTIFICATIONS_WS_MAX_RETRY_ATTEMPTS,');
    expect(dialogSocketRuntime.source).toContain('onRetry: handleRetry,');
  });

  it('notifications websocket service keeps env-driven URL and bounded reconnect policy', () => {
    const wsService = readSource('src/features/notifications/model/notifications-websocket.service.ts');
    const dialogSocketRuntime = readSource(
      'src/features/notifications/model/modules/notification-dialog/use-notification-dialog-socket.ts',
    );

    expect(wsService.source).toContain("const NOTIFICATIONS_WS_PATH = '/ws/notifications/';");
    expect(wsService.source).toContain("from '@/shared/api/ws/resolve-ws-base-url';");
    expect(wsService.source).toContain('return buildWsUrl({');
    expect(wsService.source).toContain('baseUrl: resolveWsBaseUrl(),');
    expect(wsService.source).toContain('path: NOTIFICATIONS_WS_PATH,');

    expect(dialogSocketRuntime.source).toContain('const NOTIFICATIONS_WS_MAX_RETRY_ATTEMPTS = 6;');
    expect(dialogSocketRuntime.source).toContain('const NOTIFICATIONS_WS_RECONNECT_BASE_DELAY_MS = 1_500;');
    expect(dialogSocketRuntime.source).toContain('const NOTIFICATIONS_WS_RECONNECT_MAX_DELAY_MS = 30_000;');
    expect(dialogSocketRuntime.source).toContain("console.error('Notifications WS error'");
  });

  it('settings page and settings notifications section keep integration contracts', () => {
    const settingsPage = readSource('src/pages/dashboard/settings/SettingsPage.tsx');
    const settingsSection = readSource(
      'src/features/notifications/modules/settings-notifications/SettingsNotificationsSection.tsx',
    );
    const settingsModel = readSource(
      'src/features/notifications/modules/settings-notifications/model/use-settings-notifications.ts',
    );

    expect(settingsPage.source).toContain("import { SettingsNotificationsSection } from '@/features/notifications';");
    expect(settingsPage.source).toContain('<ScrollSpy.Section value={SETTINGS_SECTION_IDS.notifications}');
    expect(settingsPage.source).toContain('<SettingsNotificationsSection />');

    expect(settingsSection.source).toContain("import { useSettingsNotifications } from './model/use-settings-notifications';");
    expect(settingsSection.source).toContain('if (isLoading && !hasLoadedData) {');
    expect(settingsSection.source).toContain('if (isError && !hasLoadedData) {');
    expect(settingsSection.source).toContain('if (isEmpty) {');
    expect(settingsSection.source).toContain('{SETTINGS_NOTIFICATION_CATEGORIES.map((group) => (');

    expect(settingsModel.source).toContain("import { queryClient } from '@/shared/api/query-client';");
    expect(settingsModel.source).toContain('const syncQueryCache = (settings: NotificationSettingsDto[]) => {');
    expect(settingsModel.source).toContain('const applyAndPersistSettings = async (nextApiSettings: NotificationSettingsDto[]) => {');
    expect(settingsModel.source).toContain('const response = await updateNotificationSettingsAsync(buildPutPayload(nextApiSettings));');
    expect(settingsModel.source).toContain('setApiSettings(previousApiSettings);');
    expect(settingsModel.source).toContain('void invalidateNotificationSettingsQuery();');
  });
});
