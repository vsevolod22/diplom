import { Button } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { Trash } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NotificationCard } from './NotificationItem';
import {
  getNotificationGroupBadgeClassName,
  getNotificationGroupLabelKey,
  resolveNotificationGroupToggleMeta,
  shouldUseNotificationGroupScrollableViewport,
  splitNotificationGroupItems,
} from '../../model/utils/notification-group-helpers';
import type { NotificationEntity, NotificationGroupType } from '../../model/types/notifications.types';

interface NotificationItemGroupProps {
  items: NotificationEntity[];
  type: NotificationGroupType;
  isActionPending?: boolean;
  onOpenNotification: (notification: NotificationEntity) => Promise<void>;
  onArchiveNotification: (notificationId: string) => Promise<void>;
  onClearGroup: (groupType: NotificationGroupType) => Promise<void>;
}

export const NotificationItemGroup = ({
  items,
  type,
  isActionPending,
  onOpenNotification,
  onArchiveNotification,
  onClearGroup,
}: NotificationItemGroupProps) => {
  const [isWrappedMore, setIsWrappedMore] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const { t } = useTranslation('notifications');
  const itemsLength = items.length;
  const hasItems = items.length > 0;
  const { hiddenLoadedCount, isToggleDisabled } = resolveNotificationGroupToggleMeta(itemsLength);
  const { visibleItems, overflowItems } = splitNotificationGroupItems(items);
  const isExpandedOrClosing = isWrappedMore || isClosing;
  const hasScrollableExpandedViewport = shouldUseNotificationGroupScrollableViewport(
    itemsLength,
    isExpandedOrClosing,
  );

  useEffect(() => {
    if (isToggleDisabled && isWrappedMore) {
      setIsClosing(true);
      setIsWrappedMore(false);
    }
  }, [isToggleDisabled, isWrappedMore]);

  const handleToggleMore = () => {
    if (isToggleDisabled) {
      return;
    }

    if (isWrappedMore) {
      setIsClosing(true);
      setIsWrappedMore(false);
      return;
    }

    setIsWrappedMore(true);
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-between items-center pr-2">
        <span
          className={cn(
            'border-2 text-center font-medium rounded-lg px-3 h-fit py-1 leading-4',
            getNotificationGroupBadgeClassName(type),
          )}
        >
          {t(getNotificationGroupLabelKey(type))}
        </span>
        <div className="flex gap-2">
          <div className="flex justify-center">
            <Button size="sm" variant="outline" onClick={handleToggleMore} disabled={isToggleDisabled}>
              {!isWrappedMore ? (
                isToggleDisabled ? (
                  t('group.show_more')
                ) : (
                  <div className="flex gap-1">
                    <span>{t('group.show_more')}</span>
                    <span className="font-medium">({hiddenLoadedCount})</span>
                  </div>
                )
              ) : (
                t('group.collapse')
              )}
            </Button>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="py-1"
            disabled={!hasItems || isActionPending}
            onClick={() => void onClearGroup(type)}
          >
            <Trash className="size-4" />
          </Button>
        </div>
      </div>
      <div
        className={cn(
          'flex flex-col gap-2',
          hasScrollableExpandedViewport
            ? 'max-h-[22rem] overflow-y-auto overscroll-contain [scrollbar-gutter:stable]'
            : 'overflow-visible',
        )}
      >
        {!hasItems && <p className="text-sm text-text-secondary py-2">{t('group.empty')}</p>}
        {hasItems &&
          visibleItems.map((item) => (
            <NotificationCard
              key={item.id}
              notification={item}
              onOpenNotification={onOpenNotification}
              onArchiveNotification={onArchiveNotification}
              isActionPending={isActionPending}
            />
          ))}
        <AnimatePresence onExitComplete={() => setIsClosing(false)}>
          {hasItems && isWrappedMore && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{
                opacity: { duration: 0.16, ease: 'easeOut' },
                y: { duration: 0.16, ease: 'easeOut' },
              }}
              className="flex flex-col gap-2"
            >
              {overflowItems.map((item) => (
                <NotificationCard
                  key={item.id}
                  notification={item}
                  onOpenNotification={onOpenNotification}
                  onArchiveNotification={onArchiveNotification}
                  isActionPending={isActionPending}
                />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
