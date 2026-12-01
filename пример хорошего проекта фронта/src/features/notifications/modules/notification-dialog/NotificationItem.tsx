import { Avatar, AvatarFallback, AvatarImage, Button } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { Check, X } from 'lucide-react';
import type { KeyboardEventHandler, MouseEventHandler } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNotificationDate } from '../../model/utils/formatNotificationDate';
import type { NotificationEntity } from '../../model/types/notifications.types';
import { isNotificationOpenActionAvailable } from '../../model/utils/notification-dialog-items';

interface NotificationCardProps {
  notification: NotificationEntity;
  onOpenNotification: (notification: NotificationEntity) => Promise<void>;
  onArchiveNotification: (notificationId: string) => Promise<void>;
  isActionPending?: boolean;
}

export const NotificationCard = ({
  notification,
  onOpenNotification,
  onArchiveNotification,
  isActionPending,
}: NotificationCardProps) => {
  const { i18n } = useTranslation();
  const { id, status, type, title, body, aggregateCount, createdAt, actorName, actorInitials, actorAvatarUrl } = notification;

  const isUnread = status === 'unread';
  const hasActorIdentity = Boolean(actorInitials || actorAvatarUrl);
  const isCardInteractive = !isActionPending && isNotificationOpenActionAvailable(notification);
  const formattedTimeLabel = formatNotificationDate(
    createdAt,
    i18n.resolvedLanguage?.startsWith('ru') ? 'ru' : 'en',
  );

  const handleOpen = () => {
    if (!isCardInteractive) {
      return;
    }

    void onOpenNotification(notification);
  };

  const handleKeyDown: KeyboardEventHandler<HTMLDivElement> = (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();
    handleOpen();
  };

  const handleArchiveClick: MouseEventHandler<HTMLButtonElement> = (event) => {
    event.stopPropagation();
    if (isActionPending) {
      return;
    }

    void onArchiveNotification(id);
  };

  return (
    <div
      className={cn(
        'px-3 flex-1 py-2 bg-background rounded-lg group transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        isCardInteractive ? 'cursor-pointer' : 'cursor-default',
        isActionPending && 'opacity-75 pointer-events-none',
      )}
      role="button"
      tabIndex={isCardInteractive ? 0 : -1}
      aria-disabled={!isCardInteractive}
      onClick={handleOpen}
      onKeyDown={handleKeyDown}
    >
      <div className="flex gap-3 min-w-0">
        <div className="flex gap-3 items-center cursor-pointer shrink-0">
          <div
            className={cn(
              'size-3 rounded-full',
              isUnread ? 'bg-blue-500' : 'bg-text-secondary',
            )}
          />
          <Avatar className="size-10 rounded-full">
            <AvatarImage src={actorAvatarUrl ?? undefined} alt={actorName ?? `${title}_avatar`} />
            <AvatarFallback className="rounded-full bg-fill-quaternary font-semibold text-[10px] text-text-secondary">
              {hasActorIdentity ? (
                actorInitials
              ) : type === 'system' ? (
                '!'
              ) : (
                <Check className="size-4 text-text-secondary" />
              )}
            </AvatarFallback>
          </Avatar>
        </div>
        <div className="flex-1 min-w-0">
          <p className="min-w-0 leading-6 font-bold truncate">{title}</p>
          <p className="leading-6 text-sm font-medium text-[#9A9FA5] light:text-[#6F767E] truncate">
            {body}
            {aggregateCount > 1 && <span className="font-bold text-foreground"> ({aggregateCount})</span>}
          </p>
        </div>
        <div className="flex flex-col justify-between items-end shrink-0">
          <span className="text-sm text-right font-semibold text-[#9A9FA5] light:text-[#6F767E]">
            {formattedTimeLabel}
          </span>
          <div className="flex">
            <Button
              variant="ghost"
              size="icon"
              className="size-5 mt-0.5 rounded-sm"
              disabled={isActionPending}
              onClick={handleArchiveClick}
            >
              <X className="size-4.5 text-text-secondary" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
