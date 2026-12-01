import DialogArrow from '@/assets/icons/DialogArrow.svg?react';
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/shared/ui';
import { Bell, Settings, Trash } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { NotificationEntity } from '../../model/types/notifications.types';
import { useNotificationDialog } from './use-notification-dialog';
import { NotificationList } from './NotificationList';

export const NotificationDialog = () => {
  const { t } = useTranslation('notifications');
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const {
    groups,
    isLoading,
    isError,
    hasIndicator,
    isReadActionPending,
    isArchiveNotificationPending,
    isClearAllPending,
    clearingGroupType,
    handleRetry,
    handleOpenNotification,
    handleArchiveNotification,
    handleClearAll,
    handleClearGroup,
  } = useNotificationDialog();

  const handleOpenNotificationWithClose = useCallback(
    async (notification: NotificationEntity) => {
      const hasRedirected = await handleOpenNotification(notification);
      if (hasRedirected) {
        setIsOpen(false);
      }
    },
    [handleOpenNotification],
  );

  const handleSettingsClick = useCallback(() => {
    setIsOpen(false);
    navigate({ pathname: '/settings', hash: '#notifications' });
  }, [navigate]);

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8 relative" aria-label={t('dialog.title')}>
          <Bell className="size-5 text-text-secondary" />
          {hasIndicator && <span className="absolute top-1 right-1 size-2 rounded-full bg-blue-500" />}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        sideOffset={18}
        className="bg-background-secondary rounded-xl max-xs:w-[90%] xs:min-w-120 flex max-h-[min(42rem,var(--radix-popover-content-available-height))] flex-col gap-6"
        align="end"
        alignOffset={-50}
      >
        <div data-side="bottom" className="absolute z-100 flex items-center justify-center -top-2.5 max-xs:right-16 right-14">
          <DialogArrow className="" />
        </div>
        <div className="flex justify-between items-center pr-2">
          <span className="text-xl font-semibold">{t('dialog.title')}</span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              className="py-1"
              aria-label={t('dialog.open_settings')}
              onClick={handleSettingsClick}
            >
              <Settings className="size-4" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="py-1"
              onClick={() => void handleClearAll()}
              disabled={isClearAllPending || clearingGroupType !== null}
            >
              {t('dialog.clear_all')} <Trash className="size-4" />
            </Button>
          </div>
        </div>
        <NotificationList
          groups={groups}
          isLoading={isLoading}
          isError={isError}
          isReadActionPending={isReadActionPending}
          isArchiveNotificationPending={isArchiveNotificationPending}
          isClearAllPending={isClearAllPending}
          clearingGroupType={clearingGroupType}
          onRetry={handleRetry}
          onOpenNotification={handleOpenNotificationWithClose}
          onArchiveNotification={handleArchiveNotification}
          onClearGroup={handleClearGroup}
        />
      </PopoverContent>
    </Popover>
  );
};
