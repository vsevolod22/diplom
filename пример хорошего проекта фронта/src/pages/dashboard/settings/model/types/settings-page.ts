import type { Theme } from '@/app/providers/theme/model/theme-provider-context';

export type SettingsSectionId = 'profile' | 'interface' | 'language' | 'notifications';

export type SettingsSectionDefinition = {
  id: SettingsSectionId;
  sidebarLabelKey: `sidebar.${string}`;
  titleKey: `sections.${string}.title`;
};

export type SettingsThemeOption = {
  theme: Theme;
  labelKey: `sections.interface.themes.${Theme}`;
};
