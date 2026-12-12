import * as Popover from '@radix-ui/react-popover';
import { useId, useRef, useState, type ReactNode } from 'react';
import { Bell, BellOff, Check, CircleCheck, CircleX, Info, TriangleAlert, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import './notification-center.css';

export type ScanNotificationTone = 'success' | 'warning' | 'error' | 'info';

export type ScanNotificationItem = {
  id: string;
  title: string;
  target: string;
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

const timestampFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function formatTimestamp(value: string) {
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? value : timestampFormatter.format(timestamp);
}

function unreadLabel(count: number, total: number) {
  if (total === 0) return 'Нет уведомлений';
  return count === 0 ? 'Все прочитаны' : `Непрочитанных: ${count}`;
}

export function NotificationCenter({ items, onRead, onReadAll, onClear }: NotificationCenterProps) {
  const titleId = useId();
  const summaryId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  const linkRefs = useRef(new Map<string, HTMLAnchorElement>());
  const [open, setOpen] = useState(false);
  const unreadCount = items.reduce((count, item) => (item.read ? count : count + 1), 0);

  const markRead = (id: string) => {
    onRead(id);
    linkRefs.current.get(id)?.focus();
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen} modal>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="scan-notifications__trigger"
          aria-label={unreadCount === 0 ? 'Уведомления' : `Уведомления, непрочитанных: ${unreadCount}`}
        >
          <Bell size={19} aria-hidden="true" />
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
        >
          <div className="scan-notifications__header">
            <div className="scan-notifications__heading">
              <h2 id={titleId} className="scan-notifications__title">
                Уведомления
              </h2>
              <p id={summaryId} className="scan-notifications__summary" aria-live="polite">
                {unreadLabel(unreadCount, items.length)}
              </p>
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
                <p className="scan-notifications__empty-title">Пока нет уведомлений</p>
                <p className="scan-notifications__empty-hint">Здесь появятся результаты проверок.</p>
              </div>
            ) : (
              <ul className="scan-notifications__list" aria-label="Уведомления">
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
                          if (node) linkRefs.current.set(item.id, node);
                          else linkRefs.current.delete(item.id);
                        }}
                        to={item.href}
                        className="scan-notifications__link"
                        onClick={() => {
                          if (!item.read) onRead(item.id);
                          setOpen(false);
                        }}
                      >
                        {item.title}
                      </Link>
                      <p className="scan-notifications__meta">
                        <span className="scan-notifications__target">{item.target}</span>
                        <span className="scan-notifications__separator" aria-hidden="true">
                          ·
                        </span>
                        <time dateTime={item.createdAt}>{formatTimestamp(item.createdAt)}</time>
                      </p>
                      <span className="scan-notifications__sr-only">
                        {toneLabels[item.tone]}. {item.read ? 'Прочитано.' : 'Не прочитано.'}
                      </span>
                    </div>
                    {item.read ? (
                      <span className="scan-notifications__read-state" title="Прочитано">
                        <Check size={15} aria-hidden="true" />
                        <span className="scan-notifications__sr-only">Прочитано</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="scan-notifications__read"
                        aria-label={`Отметить «${item.title}» прочитанным`}
                        title="Отметить прочитанным"
                        onClick={() => markRead(item.id)}
                      >
                        <Check size={15} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {items.length > 0 ? (
            <div className="scan-notifications__footer">
              <button
                type="button"
                className="scan-notifications__action"
                aria-disabled={unreadCount === 0}
                onClick={() => {
                  if (unreadCount > 0) onReadAll();
                }}
              >
                Прочитать все
              </button>
              <button
                type="button"
                className="scan-notifications__action scan-notifications__action--quiet"
                onClick={() => {
                  onClear();
                  closeButton.current?.focus();
                }}
              >
                Очистить
              </button>
            </div>
          ) : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
