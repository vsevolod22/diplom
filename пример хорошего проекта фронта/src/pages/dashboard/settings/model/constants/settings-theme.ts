import type { SettingsThemeOption } from '../types/settings-page';

export const SETTINGS_THEME_OPTIONS = [
  { theme: 'dark', labelKey: 'sections.interface.themes.dark' },
  { theme: 'light', labelKey: 'sections.interface.themes.light' },
  { theme: 'system', labelKey: 'sections.interface.themes.system' },
] as const satisfies readonly SettingsThemeOption[];
