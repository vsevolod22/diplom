import {
  BellOff,
  Check,
  CircleCheck,
  CircleX,
  Info,
  MailOpen,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useRef, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { formatScanTime } from '@/features/scans/scanDisplay';
import type { NotificationCenterProps, ScanNotificationItem, ScanNotificationTone } from '../types';

const tones = {
  success: { label: 'Успех', Icon: CircleCheck },
  warning: { label: 'Предупреждение', Icon: TriangleAlert },
  error: { label: 'Ошибка', Icon: CircleX },
  info: { label: 'Сведения', Icon: Info },
} satisfies Record<ScanNotificationTone, { label: string; Icon: LucideIcon }>;

type NotificationListProps = Pick<NotificationCenterProps, 'items' | 'onRead'> & {
  summaryId: string;
  onFollow: (event: MouseEvent<HTMLAnchorElement>, item: ScanNotificationItem) => void;
};

export function NotificationList({ items, summaryId, onRead, onFollow }: NotificationListProps) {
  return (
    <div className="scan-notifications__scroll" role="region" tabIndex={0} aria-label="Список уведомлений">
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
            <NotificationRow
              key={item.id}
              item={item}
              summaryId={summaryId}
              onRead={onRead}
              onFollow={onFollow}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function NotificationRow({
  item,
  summaryId,
  onRead,
  onFollow,
}: Omit<NotificationListProps, 'items'> & { item: ScanNotificationItem }) {
  const link = useRef<HTMLAnchorElement>(null);
  const { label, Icon } = tones[item.tone];
  const metaId = `${summaryId}-${item.id}-meta`;
  const detailId = `${summaryId}-${item.id}-detail`;

  function markRead() {
    onRead(item.id);
    link.current?.focus();
  }

  return (
    <li className="scan-notifications__item" data-tone={item.tone} data-read={item.read ? 'true' : 'false'}>
      <span className="scan-notifications__tone" aria-hidden="true">
        <Icon size={16} aria-hidden="true" />
      </span>
      <div className="scan-notifications__body">
        <Link
          ref={link}
          to={item.href}
          className="scan-notifications__link"
          aria-describedby={item.detail ? `${metaId} ${detailId}` : metaId}
          onClick={(event) => onFollow(event, item)}
        >
          {item.title}
        </Link>
        <p id={metaId} className="scan-notifications__meta">
          <span className="scan-notifications__target">{item.target}</span>
          <span className="scan-notifications__separator" aria-hidden="true">
            ·
          </span>
          <time dateTime={item.createdAt}>{formatScanTime(item.createdAt)}</time>
          {item.scanId ? <span>{item.scanId}</span> : null}
        </p>
        {item.detail ? (
          <p id={detailId} className="scan-notifications__meta">
            {item.detail}
          </p>
        ) : null}
        <span className="scan-notifications__sr-only">
          {label}. {item.read ? 'Прочитано.' : 'Не прочитано.'}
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
          onClick={markRead}
        >
          <MailOpen size={16} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}
