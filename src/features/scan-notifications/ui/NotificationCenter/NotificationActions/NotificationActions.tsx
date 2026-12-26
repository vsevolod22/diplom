import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { Button } from '@/shared/ui/actions/Button';
import type { useNotificationPopover } from '../useNotificationPopover';

export function NotificationActions({
  hasItems,
  unreadCount,
  actions,
}: {
  hasItems: boolean;
  unreadCount: number;
  actions: ReturnType<typeof useNotificationPopover>['actions'];
}) {
  const { clearButton, readAll, requestClear, confirmClear, dismiss, restoreAfterDialog } = actions;

  return (
    <>
      {hasItems ? (
        <div className="scan-notifications__footer">
          <button
            type="button"
            className="scan-notifications__action"
            aria-disabled={unreadCount === 0}
            onClick={readAll}
          >
            Прочитать все
          </button>
          <button
            ref={clearButton}
            type="button"
            className="scan-notifications__action scan-notifications__action--quiet"
            onClick={requestClear}
          >
            Очистить
          </button>
        </div>
      ) : null}
      <AlertDialog.Root
        open={confirmClear !== null}
        onOpenChange={(next) => {
          if (!next) {
            dismiss();
          }
        }}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="scan-info-overlay" />
          <AlertDialog.Content className="scan-info-dialog max-w-md" onCloseAutoFocus={restoreAfterDialog}>
            <div className="scan-info-dialog__body grid gap-4">
              <AlertDialog.Title className="scan-info-dialog__title">Очистить уведомления?</AlertDialog.Title>
              <AlertDialog.Description>
                Непрочитанные уведомления тоже исчезнут. Отчёты останутся в истории.
              </AlertDialog.Description>
              <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                <AlertDialog.Cancel asChild>
                  <Button type="button" variant="secondary">
                    Отмена
                  </Button>
                </AlertDialog.Cancel>
                <AlertDialog.Action asChild>
                  <Button type="button" onClick={() => confirmClear?.()}>
                    Очистить
                  </Button>
                </AlertDialog.Action>
              </div>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}
