import * as AlertDialog from '@radix-ui/react-alert-dialog';
import * as Popover from '@radix-ui/react-popover';
import { useId, useRef, useState, type ReactNode } from 'react';
import { Bell, BellOff, Check, CircleCheck, CircleX, Info, MailOpen, TriangleAlert, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatScanTime } from '@/features/scans/scanDisplay';
import { Button } from '@/shared/ui/actions/Button';
import { PreferenceSaveWarning } from '@/shared/ui/feedback/PreferenceSaveWarning';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import './notification-center.css';

export type ScanNotificationTone = 'success' | 'warning' | 'error' | 'info';

export type ScanNotificationItem = {
  id: string;
  title: string;
  target: string;
  detail?: string;
  scanId?: string;
  href: string;
  createdAt: string;
  read: boolean;
  tone: ScanNotificationTone;
};

export type NotificationCenterProps = {
  items: readonly ScanNotificationItem[];
  onRead: (id: string) => void;
  onReadAll: () => void;
  onClear: () => void;
  retrySave?: () => boolean;
};

const toneLabels = {
  success: 'Успех',
  warning: 'Предупреждение',
  error: 'Ошибка',
  info: 'Сведения',
} satisfies Record<ScanNotificationTone, string>;

const toneIcons: Record<ScanNotificationTone, ReactNode> = {
  success: <CircleCheck size={16} aria-hidden="true" />,
  warning: <TriangleAlert size={16} aria-hidden="true" />,
  error: <CircleX size={16} aria-hidden="true" />,
  info: <Info size={16} aria-hidden="true" />,
};

function unreadLabel(count: number) {
  return count === 0 ? 'Все прочитаны' : `Непрочитанных: ${count}`;
}

const saveError = 'Изменения уведомлений не сохранены. Освободите место в браузере.';

export function NotificationCenter({
  items,
  onRead,
  onReadAll,
  onClear,
  retrySave,
}: NotificationCenterProps) {
  const titleId = useId();
  const summaryId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const linkRefs = useRef(new Map<string, HTMLAnchorElement>());
  const anchorAfterClose = useRef('');
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState<(() => void) | null>(null);
  useErrorToast(!open && retrySave ? saveError : null, retrySave);
  const unreadCount = items.reduce((count, item) => (item.read ? count : count + 1), 0);

  const markRead = (id: string) => {
    onRead(id);
    linkRefs.current.get(id)?.focus();
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          anchorAfterClose.current = '';
        } else {
          setConfirmClear(null);
        }

        setOpen(next);
      }}
    >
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
            if (confirmClear) {
              event.preventDefault();
            }
          }}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            closeButton.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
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
          }}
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

          <div
            className="scan-notifications__scroll"
            role="region"
            tabIndex={0}
            aria-label="Список уведомлений"
          >
            {items.length === 0 ? (
              <div className="scan-notifications__empty">
                <BellOff size={28} aria-hidden="true" />
                <p id={summaryId} className="scan-notifications__empty-title" role="status">
                  Пока нет уведомлений
                </p>
                <p className="scan-notifications__empty-hint">Здесь появятся результаты проверок.</p>
              </div>
            ) : (
              <ul className="scan-notifications__list" role="list" aria-label="Уведомления">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className="scan-notifications__item"
                    data-tone={item.tone}
                    data-read={item.read ? 'true' : 'false'}
                  >
                    <span className="scan-notifications__tone" aria-hidden="true">
                      {toneIcons[item.tone]}
                    </span>
                    <div className="scan-notifications__body">
                      <Link
                        ref={(node) => {
                          if (node) {
                            linkRefs.current.set(item.id, node);
                          } else {
                            linkRefs.current.delete(item.id);
                          }
                        }}
                        to={item.href}
                        className="scan-notifications__link"
                        aria-describedby={`${summaryId}-${item.id}-meta${item.detail ? ` ${summaryId}-${item.id}-detail` : ''}`}
                        onClick={(event) => {
                          if (
                            event.button === 0 &&
                            !event.metaKey &&
                            !event.ctrlKey &&
                            !event.shiftKey &&
                            !event.altKey
                          ) {
                            anchorAfterClose.current = item.href.split('#')[1] ?? '';
                          }

                          if (!item.read) {
                            onRead(item.id);
                          }

                          setOpen(false);
                        }}
                      >
                        {item.title}
                      </Link>
                      <p id={`${summaryId}-${item.id}-meta`} className="scan-notifications__meta">
                        <span className="scan-notifications__target">{item.target}</span>
                        <span className="scan-notifications__separator" aria-hidden="true">
                          ·
                        </span>
                        <time dateTime={item.createdAt}>{formatScanTime(item.createdAt)}</time>
                        {item.scanId ? <span>{item.scanId}</span> : null}
                      </p>
                      {item.detail ? (
                        <p id={`${summaryId}-${item.id}-detail`} className="scan-notifications__meta">
                          {item.detail}
                        </p>
                      ) : null}
                      <span className="scan-notifications__sr-only">
                        {toneLabels[item.tone]}. {item.read ? 'Прочитано.' : 'Не прочитано.'}
                      </span>
                    </div>
                    {item.read ? (
                      <span className="scan-notifications__read-state" title="Прочитано" aria-hidden="true">
                        <Check size={15} aria-hidden="true" />
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="scan-notifications__read"
                        aria-label={`Отметить «${item.title}» прочитанным: ${item.target}${item.scanId ? `, ${item.scanId}` : ''}`}
                        title="Отметить прочитанным"
                        onClick={() => markRead(item.id)}
                      >
                        <MailOpen size={16} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {retrySave ? (
            <div className="scan-notifications__warning">
              <PreferenceSaveWarning
                message={saveError}
                onRetry={() => {
                  if (retrySave()) {
                    closeButton.current?.focus();
                  }
                }}
              />
            </div>
          ) : null}

          {items.length > 0 ? (
            <div className="scan-notifications__footer">
              <button
                type="button"
                className="scan-notifications__action"
                aria-disabled={unreadCount === 0}
                onClick={() => {
                  if (unreadCount > 0) {
                    onReadAll();
                  }
                }}
              >
                Прочитать все
              </button>
              <button
                ref={clearButton}
                type="button"
                className="scan-notifications__action scan-notifications__action--quiet"
                onClick={() => {
                  if (unreadCount > 0) {
                    // Keep the action scoped to the records shown before the dialog opened.
                    setConfirmClear(() => onClear);

                    return;
                  }

                  onClear();
                  closeButton.current?.focus();
                }}
              >
                Очистить
              </button>
            </div>
          ) : null}
          <AlertDialog.Root
            open={confirmClear !== null}
            onOpenChange={(next) => {
              if (!next) {
                setConfirmClear(null);
              }
            }}
          >
            <AlertDialog.Portal>
              <AlertDialog.Overlay className="scan-info-overlay" />
              <AlertDialog.Content
                className="scan-info-dialog max-w-md"
                onCloseAutoFocus={(event) => {
                  event.preventDefault();

                  if (document.activeElement === document.body) {
                    (clearButton.current ?? closeButton.current)?.focus();
                  }
                }}
              >
                <div className="scan-info-dialog__body grid gap-4">
                  <AlertDialog.Title className="scan-info-dialog__title">
                    Очистить уведомления?
                  </AlertDialog.Title>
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
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
