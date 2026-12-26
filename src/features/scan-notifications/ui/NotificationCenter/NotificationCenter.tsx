import * as Popover from '@radix-ui/react-popover';
import { Bell, X } from 'lucide-react';
import { useId } from 'react';
import { PreferenceSaveWarning } from '@/shared/ui/feedback/PreferenceSaveWarning';
import { NotificationActions } from './NotificationActions/NotificationActions';
import { NotificationList } from './NotificationList/NotificationList';
import type { NotificationCenterProps } from './types';
import { useNotificationPopover } from './useNotificationPopover';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import './notification-center.css';

export type { NotificationCenterProps, ScanNotificationItem, ScanNotificationTone } from './types';

function unreadLabel(count: number) {
  return count === 0 ? 'Все прочитаны' : `Непрочитанных: ${count}`;
}

export function NotificationCenter(props: NotificationCenterProps) {
  const { items, onRead } = props;
  const titleId = useId();
  const summaryId = useId();
  const { open, changeOpen, unreadCount, closeButton, focusClose, follow, focusReport, warning, actions } =
    useNotificationPopover(props);

  return (
    <Popover.Root open={open} onOpenChange={changeOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="scan-notifications__trigger"
          aria-label={unreadCount === 0 ? 'Уведомления' : `Уведомления, непрочитанных: ${unreadCount}`}
        >
          <Bell size={18} strokeWidth={1.8} aria-hidden="true" />
          {unreadCount > 0 ? <span className="scan-notifications__indicator" aria-hidden="true" /> : null}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="scan-notifications__content"
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={8}
          aria-labelledby={titleId}
          aria-describedby={summaryId}
          onInteractOutside={(event) => {
            if (actions.confirmClear) {
              event.preventDefault();
            }
          }}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            focusClose();
          }}
          onCloseAutoFocus={focusReport}
        >
          <div className="scan-notifications__header">
            <div className="scan-notifications__heading">
              <h2 id={titleId} className="scan-notifications__title">
                Уведомления
              </h2>
              {items.length > 0 ? (
                <p id={summaryId} className="scan-notifications__summary" aria-live="polite">
                  {unreadLabel(unreadCount)}
                </p>
              ) : null}
            </div>
            <Popover.Close asChild>
              <button
                ref={closeButton}
                type="button"
                className="scan-notifications__close"
                aria-label="Закрыть уведомления"
              >
                <X size={17} aria-hidden="true" />
              </button>
            </Popover.Close>
          </div>

          <NotificationList items={items} summaryId={summaryId} onRead={onRead} onFollow={follow} />
          {warning ? (
            <div className="scan-notifications__warning">
              <PreferenceSaveWarning {...warning} />
            </div>
          ) : null}
          <NotificationActions hasItems={items.length > 0} unreadCount={unreadCount} actions={actions} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
