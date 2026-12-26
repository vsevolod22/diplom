import { useRef, useState, type MouseEvent } from 'react';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import type { NotificationCenterProps, ScanNotificationItem } from './types';

const saveError = 'Изменения уведомлений не сохранены. Освободите место в браузере.';

export function useNotificationPopover({
  items,
  onRead,
  onReadAll,
  onClear,
  retrySave,
}: NotificationCenterProps) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const anchorAfterClose = useRef('');
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState<(() => void) | null>(null);
  useErrorToast(!open && retrySave ? saveError : null, retrySave);
  const unreadCount = items.reduce((count, item) => (item.read ? count : count + 1), 0);

  function changeOpen(next: boolean) {
    if (next) {
      anchorAfterClose.current = '';
    } else {
      setConfirmClear(null);
    }

    setOpen(next);
  }

  function focusClose() {
    closeButton.current?.focus();
  }

  function follow(event: MouseEvent<HTMLAnchorElement>, item: ScanNotificationItem) {
    if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      anchorAfterClose.current = item.href.split('#')[1] ?? '';
    }

    if (!item.read) {
      onRead(item.id);
    }

    setOpen(false);
  }

  function focusReport(event: Event) {
    const anchor = anchorAfterClose.current;

    if (!anchor || window.location.hash !== `#${anchor}`) {
      return;
    }

    const target = document.getElementById(anchor);

    if (!target || target.closest('[hidden]')) {
      return;
    }

    event.preventDefault();
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'start', behavior: 'instant' });
  }

  function readAll() {
    if (unreadCount > 0) {
      onReadAll();
    }
  }

  function requestClear() {
    if (unreadCount > 0) {
      // Keep the action scoped to the records shown before the dialog opened.
      setConfirmClear(() => onClear);

      return;
    }

    onClear();
    focusClose();
  }

  function restoreAfterDialog(event: Event) {
    event.preventDefault();

    if (document.activeElement === document.body) {
      (clearButton.current ?? closeButton.current)?.focus();
    }
  }

  function retry() {
    if (retrySave?.()) {
      focusClose();
    }
  }

  return {
    open,
    changeOpen,
    unreadCount,
    closeButton,
    focusClose,
    follow,
    focusReport,
    warning: retrySave ? { message: saveError, onRetry: retry } : null,
    actions: {
      clearButton,
      readAll,
      requestClear,
      confirmClear,
      dismiss: () => setConfirmClear(null),
      restoreAfterDialog,
    },
  };
}
