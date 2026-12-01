import { useEffect, useRef, useState } from 'react';
import { queryClient } from '@/shared/api/query-client';
import { parseApiError } from '@/shared/api/parse-api-error';
import { notificationSettingsQueryOptions, useNotificationSettingsQuery } from '@/features/notifications/model/api/use-notification-settings-query';
import type { SettingItemDTO } from '@/shared/api/kubb/types';
import {
  applyUiToggleToApiSettings,
  buildPutPayload,
  deriveUiStateFromApiSettings,
  getApiBackedItemIdsForGroup,
  isGroupToggleable,
  isItemApiBacked,
  isItemToggleable,
} from '@/features/notifications/model/adapters/notification-settings-adapter';
import type {
  SettingsNotificationCategoryId,
  SettingsNotificationCategoryDefinition,
  SettingsNotificationItemId,
} from '@/features/notifications/model/types/settings-notifications.types';
import { useUpdateNotificationSettings } from '@/features/notifications/model/api/use-update-notification-settings';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';

const notificationSettingsGetOptions = notificationSettingsQueryOptions();

export const useSettingsNotifications = () => {
  const { t } = useTranslation('notifications');

  const {
    data: settingsData,
    isLoading: isSettingsLoading,
    isError: isSettingsError,
    refetch: refetchSettings,
  } = useNotificationSettingsQuery();

  const { updateNotificationSettingsAsync } = useUpdateNotificationSettings();

  const [apiSettings, setApiSettings] = useState<SettingItemDTO[] | null>(null);
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const [pendingItemIds, setPendingItemIds] = useState<SettingsNotificationItemId[]>([]);
  const [pendingGroupIds, setPendingGroupIds] = useState<SettingsNotificationCategoryId[]>([]);
  const confirmedApiSettingsRef = useRef<SettingItemDTO[] | null>(null);
  const queuedApiSettingsRef = useRef<SettingItemDTO[] | null>(null);
  const isFlushingRef = useRef(false);
  const itemsStateByGroup = apiSettings ? deriveUiStateFromApiSettings(apiSettings) : null;
  const hasLoadedData = apiSettings !== null && itemsStateByGroup !== null;
  const isLoading = isSettingsLoading && !hasLoadedData;
  const isError = isSettingsError;
  const isEmpty = hasLoadedData && apiSettings.length === 0;

  useEffect(() => {
    if (settingsData === undefined || isFlushingRef.current || queuedApiSettingsRef.current) {
      return;
    }

    const normalizedSettings = Array.isArray(settingsData) ? (settingsData as SettingItemDTO[]) : [];
    confirmedApiSettingsRef.current = normalizedSettings;
    setApiSettings(normalizedSettings);
  }, [settingsData]);

  const syncQueryCache = (settings: SettingItemDTO[]) => {
    queryClient.setQueryData<SettingItemDTO[]>(notificationSettingsGetOptions.queryKey, settings);
  };

  const clearPendingTargets = () => {
    setPendingItemIds([]);
    setPendingGroupIds([]);
  };

  const addPendingItem = (itemId: SettingsNotificationItemId) => {
    setPendingItemIds((prev) => (prev.includes(itemId) ? prev : [...prev, itemId]));
  };

  const addPendingGroup = (groupId: SettingsNotificationCategoryId) => {
    setPendingGroupIds((prev) => (prev.includes(groupId) ? prev : [...prev, groupId]));
  };

  const getSaveErrorMessage = (error: unknown) => {
    const parsedError = parseApiError(error);

    if (typeof parsedError.detail === 'string') {
      return parsedError.detail;
    }

    return parsedError.message ?? t('settings.save_error');
  };

  const flushQueuedSettings = async () => {
    if (isFlushingRef.current) {
      return;
    }

    const snapshot = queuedApiSettingsRef.current;
    if (!snapshot) {
      return;
    }

    queuedApiSettingsRef.current = null;
    isFlushingRef.current = true;
    const rollbackSnapshot = confirmedApiSettingsRef.current ?? snapshot;

    try {
      const response = await updateNotificationSettingsAsync(buildPutPayload(snapshot));
      const normalizedSettings = Array.isArray(response.items)
        ? (response.items as SettingItemDTO[])
        : snapshot;

      confirmedApiSettingsRef.current = normalizedSettings;
      setSaveErrorMessage(null);

      if (!queuedApiSettingsRef.current) {
        setApiSettings(normalizedSettings);
        syncQueryCache(normalizedSettings);
      }
    } catch (error) {
      if (!queuedApiSettingsRef.current) {
        const rollbackSettings = confirmedApiSettingsRef.current ?? rollbackSnapshot;
        const nextErrorMessage = getSaveErrorMessage(error);

        setApiSettings(rollbackSettings);
        syncQueryCache(rollbackSettings);
        setSaveErrorMessage(nextErrorMessage);
        toast.error(nextErrorMessage);
      }
    } finally {
      isFlushingRef.current = false;

      if (queuedApiSettingsRef.current) {
        void flushQueuedSettings();
        return;
      }

      clearPendingTargets();
    }
  };

  const enqueueSettingsChange = (
    nextApiSettings: SettingItemDTO[],
    target:
      | { type: 'item'; itemId: SettingsNotificationItemId }
      | { type: 'group'; groupId: SettingsNotificationCategoryId },
  ) => {
    setSaveErrorMessage(null);
    setApiSettings(nextApiSettings);
    syncQueryCache(nextApiSettings);
    queuedApiSettingsRef.current = nextApiSettings;
    void queryClient.cancelQueries({
      queryKey: notificationSettingsGetOptions.queryKey,
    });

    if (target.type === 'item') {
      addPendingItem(target.itemId);
    } else {
      addPendingGroup(target.groupId);
    }

    void flushQueuedSettings();
  };

  const getGroupChecked = (group: SettingsNotificationCategoryDefinition): boolean => {
    if (group.id === 'system') {
      return true;
    }

    if (!itemsStateByGroup || !apiSettings) {
      return false;
    }

    const toggleableItems = getApiBackedItemIdsForGroup(group.id, apiSettings).filter((itemId: SettingsNotificationItemId) =>
      isItemToggleable(itemId, apiSettings),
    );
    if (toggleableItems.length === 0) {
      return false;
    }

    return toggleableItems.some((itemId: SettingsNotificationItemId) => itemsStateByGroup[group.id]?.[itemId] === true);
  };

  const handleItemCheckedChange = (itemId: SettingsNotificationItemId, checked: boolean) => {
    if (!apiSettings || !isItemApiBacked(itemId, apiSettings) || !isItemToggleable(itemId, apiSettings)) {
      return;
    }

    const nextApiSettings = applyUiToggleToApiSettings(apiSettings, {
      type: 'item',
      itemId,
      checked,
    });
    if (nextApiSettings === apiSettings) {
      return;
    }

    enqueueSettingsChange(nextApiSettings, {
      type: 'item',
      itemId,
    });
  };

  const handleGroupCheckedChange = (group: SettingsNotificationCategoryDefinition, checked: boolean) => {
    if (!apiSettings || !group.canToggle || !isGroupToggleable(group.id, apiSettings)) {
      return;
    }

    const nextApiSettings = applyUiToggleToApiSettings(apiSettings, {
      type: 'group',
      groupId: group.id,
      checked,
    });
    if (nextApiSettings === apiSettings) {
      return;
    }

    enqueueSettingsChange(nextApiSettings, {
      type: 'group',
      groupId: group.id,
    });
  };

  const refetch = refetchSettings;

  const isItemApiBackedBySettings = (itemId: SettingsNotificationItemId) => {
    if (!apiSettings) {
      return false;
    }

    return isItemApiBacked(itemId, apiSettings);
  };

  const isItemToggleableBySettings = (itemId: SettingsNotificationItemId) => {
    if (!apiSettings) {
      return false;
    }

    return isItemToggleable(itemId, apiSettings);
  };

  const isGroupToggleableBySettings = (groupId: SettingsNotificationCategoryDefinition['id']) => {
    if (!apiSettings) {
      return false;
    }

    return isGroupToggleable(groupId, apiSettings);
  };

  const isItemPending = (itemId: SettingsNotificationItemId) => pendingItemIds.includes(itemId);

  const isGroupPending = (groupId: SettingsNotificationCategoryId) => pendingGroupIds.includes(groupId);

  return {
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
    isItemApiBacked: isItemApiBackedBySettings,
    isItemToggleable: isItemToggleableBySettings,
    isGroupToggleable: isGroupToggleableBySettings,
    isItemPending,
    isGroupPending,
  };
};
