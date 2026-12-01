import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-143 notifications component integration contracts', () => {
  it('keeps notifications entrypoint integrated in dashboard shell layout header', () => {
    const layoutHeader = readSource('src/app/providers/layout/LayoutHeader/LayoutHeader.tsx');

    expect(layoutHeader.source).toContain("import { NotificationDialog } from '@/features/notifications';");
    expect(layoutHeader.source).toContain('<NotificationDialog />');
    expect(layoutHeader.source).toContain('<Link to="/settings"');
  });

  it('keeps NotificationDialog orchestration contracts for popover, redirect close and settings deep-link', () => {
    const dialog = readSource('src/features/notifications/NotificationDialog.tsx');

    expect(dialog.source).toContain("import { useNotificationDialog } from './model/use-notification-dialog';");
    expect(dialog.source).toContain("import { NotificationList } from './NotificationList';");
    expect(dialog.source).toContain('const [isOpen, setIsOpen] = useState(false);');
    expect(dialog.source).toContain('const hasRedirected = await handleOpenNotification(notification);');
    expect(dialog.source).toContain('if (hasRedirected) {');
    expect(dialog.source).toContain('setIsOpen(false);');
    expect(dialog.source).toContain("navigate({ pathname: '/settings', hash: '#notifications' });");
    expect(dialog.source).toContain('<Popover open={isOpen} onOpenChange={setIsOpen}>');
    expect(dialog.source).toContain('max-h-[min(42rem,var(--radix-popover-content-available-height))]');
    expect(dialog.source).toContain('<NotificationList');
    expect(dialog.source).toContain('disabled={isClearAllPending || clearingGroupType !== null}');
  });

  it('keeps NotificationList integrated with helper-driven state and group rendering', () => {
    const notificationList = readSource('src/features/notifications/NotificationList.tsx');

    expect(notificationList.source).toContain(
      "from './model/modules/notification-component/notification-component-helpers';",
    );
    expect(notificationList.source).toContain('const hasAnyNotifications = hasNotificationGroupItems(groups);');
    expect(notificationList.source).toContain('const groupViewModels = buildNotificationGroupViewModels({');
    expect(notificationList.source).toContain('if (isLoading && !hasAnyNotifications) {');
    expect(notificationList.source).toContain('if (isError && !hasAnyNotifications) {');
    expect(notificationList.source).toContain('if (!hasAnyNotifications) {');
    expect(notificationList.source).toContain('className="flex-1 min-h-0 grid place-content-center min-h-70"');
    expect(notificationList.source).toContain('className="flex flex-1 min-h-0 flex-col gap-5 overflow-y-auto pr-1"');
    expect(notificationList.source).toContain('groupViewModels.map(({ type, items, isActionPending }) =>');
    expect(notificationList.source).toContain('<NotificationItemGroup');
  });

  it('keeps NotificationGroup integrated with helper-driven toggle, split and pending contracts', () => {
    const notificationGroup = readSource('src/features/notifications/NotificationGroup.tsx');

    expect(notificationGroup.source).toContain(
      "from './model/modules/notification-component/notification-component-helpers';",
    );
    expect(notificationGroup.source).toContain('resolveNotificationGroupToggleMeta(itemsLength)');
    expect(notificationGroup.source).toContain('splitNotificationGroupItems(items)');
    expect(notificationGroup.source).toContain('shouldUseNotificationGroupScrollableViewport(');
    expect(notificationGroup.source).toContain('getNotificationGroupBadgeClassName(type)');
    expect(notificationGroup.source).toContain('getNotificationGroupLabelKey(type)');
    expect(notificationGroup.source).toContain('if (isToggleDisabled && isWrappedMore) {');
    expect(notificationGroup.source).toContain('disabled={!hasItems || isActionPending}');
    expect(notificationGroup.source).toContain('onClick={() => void onClearGroup(type)}');
    expect(notificationGroup.source).toContain('{hasItems && isWrappedMore && (');
  });

  it('keeps NotificationCard interaction contracts and preserves TASK-141/TASK-142 outcomes', () => {
    const notificationItem = readSource('src/features/notifications/NotificationItem.tsx');
    const dialogModel = readSource('src/features/notifications/model/use-notification-dialog.ts');
    const componentHelpers = readSource(
      'src/features/notifications/model/modules/notification-component/notification-component-helpers.ts',
    );

    expect(notificationItem.source).toContain('role="button"');
    expect(notificationItem.source).toContain('tabIndex={isCardInteractive ? 0 : -1}');
    expect(notificationItem.source).toContain('aria-disabled={!isCardInteractive}');
    expect(notificationItem.source).toContain("if (event.key !== 'Enter' && event.key !== ' ') {");
    expect(notificationItem.source).toContain('event.preventDefault();');
    expect(notificationItem.source).toContain('event.stopPropagation();');
    expect(notificationItem.source).toContain('if (!isCardInteractive) {');
    expect(notificationItem.source).toContain('const hasActorIdentity = Boolean(actorInitials || actorAvatarUrl);');
    expect(notificationItem.source).toContain("<Check className=\"size-4 text-text-secondary\" />");
    expect(notificationItem.source).toContain('eventKey,');
    expect(notificationItem.source).toContain('void onOpenNotification(notification);');
    expect(notificationItem.source).toContain('void onArchiveNotification(id);');

    expect(dialogModel.source).toContain("import { useAuthStore } from '@/features/auth';");
    expect(dialogModel.source).toContain('useAuthStore((state) => state.access_token)');
    expect(componentHelpers.source).toContain('export const buildNotificationGroupViewModels =');
    expect(componentHelpers.source).toContain('export const resolveNotificationGroupToggleMeta =');
  });
});
