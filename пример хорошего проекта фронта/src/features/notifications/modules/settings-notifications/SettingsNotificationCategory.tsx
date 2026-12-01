import { Switch } from '@/shared/ui';
import type {
  SettingsNotificationCategoryDefinition,
  SettingsNotificationItemId,
  SettingsNotificationItemsState,
} from '@/features/notifications/model/types/settings-notifications.types';
import { useTranslation } from 'react-i18next';
import { SettingsNotificationRow } from './SettingsNotificationRow';

interface SettingsNotificationCategoryProps {
  group: SettingsNotificationCategoryDefinition;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  itemStates: SettingsNotificationItemsState;
  isGroupPending: boolean;
  isItemApiBacked: (itemId: SettingsNotificationItemId) => boolean;
  isItemToggleable: (itemId: SettingsNotificationItemId) => boolean;
  isGroupToggleable: boolean;
  isItemPending: (itemId: SettingsNotificationItemId) => boolean;
  onItemCheckedChange: (itemId: SettingsNotificationItemId, checked: boolean) => void;
}

export const SettingsNotificationCategory = ({
  group,
  checked,
  onCheckedChange,
  itemStates,
  isGroupPending,
  isItemApiBacked,
  isItemToggleable,
  isGroupToggleable,
  isItemPending,
  onItemCheckedChange,
}: SettingsNotificationCategoryProps) => {
  const { t } = useTranslation('notifications');
  const title = t(group.titleKey);
  const hasApiBackedItems = group.items.some((item) => isItemApiBacked(item.id));
  const isGroupDisabled = isGroupPending || !group.canToggle || !hasApiBackedItems || !isGroupToggleable;

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl flex justify-between items-center px-4 bg-fill-secondary py-4 border border-border">
        <div className="flex flex-col">
          <p className="font-semibold leading-tight lg:text-lg lg:leading-tight">{title}</p>
          <p className="mt-1 text-sm leading-snug">{t(group.descriptionKey)}</p>
        </div>
        <Switch
          checked={checked}
          onCheckedChange={onCheckedChange}
          disabled={isGroupDisabled}
          aria-label={title}
          className="mt-0.5 shrink-0"
        />
      </div>
      <div className="flex flex-col">
        {group.items.map((item, index) => (
          <SettingsNotificationRow
            key={item.id}
            title={t(item.titleKey)}
            description={t(item.descriptionKey)}
            checked={itemStates[item.id] ?? item.defaultEnabled}
            onCheckedChange={(itemChecked) => {
              onItemCheckedChange(item.id, itemChecked);
            }}
            disabled={
              isGroupPending || !isItemApiBacked(item.id) || !group.canToggle || !isItemToggleable(item.id)
            }
            isPending={isGroupPending || isItemPending(item.id)}
            unsupportedHint={!isItemApiBacked(item.id) ? t('settings.unsupported') : undefined}
            withTopBorder={index === 0}
          />
        ))}
      </div>
    </div>
  );
};
