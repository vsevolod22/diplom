import { useMemo } from 'react';
import type { TFunction } from 'i18next';
import type { ProjectSettingsNavigationItem, SettingsTab } from '../types/settings.types';

interface UseProjectSettingsNavigationParams {
  t: TFunction<['project', 'global']>;
  onTabChange: (tab: SettingsTab) => void;
}

/**
 * Собирает список вкладок настроек с локализованными подписями.
 */
export const useProjectSettingsNavigation = ({
  t,
  onTabChange,
}: UseProjectSettingsNavigationParams): ProjectSettingsNavigationItem[] => {
  return useMemo(
    () => [
      { id: 'about', label: t('settings.navigation.about'), onClick: () => onTabChange('about') },
      { id: 'access', label: t('settings.navigation.access'), onClick: () => onTabChange('access') },
      {
        id: 'integrations',
        label: t('settings.navigation.integrations'),
        onClick: () => onTabChange('integrations'),
      },
    ],
    [onTabChange, t],
  );
};
