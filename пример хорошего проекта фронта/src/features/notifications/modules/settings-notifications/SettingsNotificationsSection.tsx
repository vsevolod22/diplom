import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui';
import { SETTINGS_NOTIFICATION_CATEGORIES } from '@/features/notifications/model/constants/settings-notification-groups';
import { useSettingsNotifications } from './use-settings-notifications';
import { SettingsNotificationCategory } from './SettingsNotificationCategory';
import { SettingsNotificationsSkeleton } from './SettingsNotificationsSkeleton';

export const SettingsNotificationsSection = () => {
  const { t } = useTranslation('notifications');
  const {
    isLoading,
    isError,
    refetch,
    hasLoadedData,
    isEmpty,
    saveErrorMessage,
    itemsStateByGroup,
    getGroupChecked,
    handleItemCheckedChange,
    handleGroupCheckedChange,
    isItemApiBacked,
    isItemToggleable,
    isGroupToggleable,
    isItemPending,
    isGroupPending,
  } = useSettingsNotifications();

  if (isLoading && !hasLoadedData) {
    return (
      <div aria-label={t('settings.loading')}>
        <SettingsNotificationsSkeleton />
      </div>
    );
  }

  if (isError && !hasLoadedData) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
        <p className="font-medium text-destructive">{t('settings.error')}</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-3"
          onClick={() => {
            void refetch();
          }}
        >
          {t('settings.retry')}
        </Button>
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className="rounded-xl border border-border/70 bg-fill-secondary p-4">
        <p className="text-text-secondary text-sm">{t('list.empty')}</p>
      </div>
    );
  }

  if (!hasLoadedData || !itemsStateByGroup) {
    return null;
  }

  return (
    <div className="flex flex-col gap-7">
      {saveErrorMessage ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
          <p className="font-medium text-destructive">{saveErrorMessage}</p>
        </div>
      ) : null}
      {SETTINGS_NOTIFICATION_CATEGORIES.map((group) => (
        <SettingsNotificationCategory
          key={group.id}
          group={group}
          checked={getGroupChecked(group)}
          onCheckedChange={(checked) => {
            handleGroupCheckedChange(group, checked);
          }}
          itemStates={itemsStateByGroup[group.id] ?? {}}
          isGroupPending={isGroupPending(group.id)}
          isItemApiBacked={isItemApiBacked}
          isItemToggleable={isItemToggleable}
          isGroupToggleable={isGroupToggleable(group.id)}
          isItemPending={isItemPending}
          onItemCheckedChange={(itemId, checked) => {
            handleItemCheckedChange(itemId, checked);
          }}
        />
      ))}
    </div>
  );
};
