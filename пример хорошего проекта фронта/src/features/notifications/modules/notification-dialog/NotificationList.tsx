import { NotificationItemGroup } from './NotificationGroup';
import { Button } from '@/shared/ui';
import { useTranslation } from 'react-i18next';
import {
  buildNotificationGroupViewModels,
  hasNotificationGroupItems,
} from '../../model/utils/notification-group-helpers';
import type {
  NotificationEntity,
  NotificationGroupType,
  NotificationGroupsData,
} from '../../model/types/notifications.types';

interface NotificationListProps {
  groups: NotificationGroupsData;
  isLoading: boolean;
  isError: boolean;
  isReadActionPending: boolean;
  isArchiveNotificationPending: boolean;
  isClearAllPending: boolean;
  clearingGroupType: NotificationGroupType | null;
  onRetry: () => void;
  onOpenNotification: (notification: NotificationEntity) => Promise<void>;
  onArchiveNotification: (notificationId: string) => Promise<void>;
  onClearGroup: (groupType: NotificationGroupType) => Promise<void>;
}

export const NotificationList = ({
  groups,
  isLoading,
  isError,
  isReadActionPending,
  isArchiveNotificationPending,
  isClearAllPending,
  clearingGroupType,
  onRetry,
  onOpenNotification,
  onArchiveNotification,
  onClearGroup,
}: NotificationListProps) => {
  const { t } = useTranslation('notifications');
  const hasAnyNotifications = hasNotificationGroupItems(groups);
  const groupViewModels = buildNotificationGroupViewModels({
    groups,
    isReadActionPending,
    isArchiveNotificationPending,
    isClearAllPending,
    clearingGroupType,
  });

  if (isLoading && !hasAnyNotifications) {
    return (
      <div className="flex-1 min-h-0 grid place-content-center min-h-70">
        <p className="text-lg text-text-secondary font-medium py-2">{t('settings.loading')}</p>
      </div>
    );
  }

  if (isError && !hasAnyNotifications) {
    return (
      <div className="flex-1 min-h-0 grid place-content-center min-h-70 gap-2">
        <p className="text-lg text-text-secondary font-medium py-2">{t('settings.error')}</p>
        <Button size="sm" variant="outline" onClick={onRetry}>
          {t('settings.retry')}
        </Button>
      </div>
    );
  }

  if (!hasAnyNotifications) {
    return (
      <div className="flex-1 min-h-0 grid place-content-center min-h-70">
        <p className="text-lg text-text-secondary font-medium py-2">{t('list.empty')}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 min-h-0 flex-col gap-5 overflow-y-auto pr-1">
      {groupViewModels.map(({ type, items, isActionPending }) => (
        <NotificationItemGroup
          key={type}
          type={type}
          items={items}
          onOpenNotification={onOpenNotification}
          onArchiveNotification={onArchiveNotification}
          onClearGroup={onClearGroup}
          isActionPending={isActionPending}
        />
      ))}
    </div>
  );
};
