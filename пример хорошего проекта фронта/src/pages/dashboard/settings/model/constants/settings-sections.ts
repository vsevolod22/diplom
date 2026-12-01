import type { SettingsSectionDefinition, SettingsSectionId } from '../types/settings-page';

export const SETTINGS_SECTION_IDS = {
  profile: 'profile',
  interface: 'interface',
  language: 'language',
  notifications: 'notifications',
} as const;

export const SETTINGS_SECTIONS = [
  {
    id: SETTINGS_SECTION_IDS.profile,
    sidebarLabelKey: 'sidebar.profile',
    titleKey: 'sections.profile.title',
  },
  {
    id: SETTINGS_SECTION_IDS.interface,
    sidebarLabelKey: 'sidebar.interface',
    titleKey: 'sections.interface.title',
  },
  {
    id: SETTINGS_SECTION_IDS.language,
    sidebarLabelKey: 'sidebar.language',
    titleKey: 'sections.language.title',
  },
  {
    id: SETTINGS_SECTION_IDS.notifications,
    sidebarLabelKey: 'sidebar.notifications',
    titleKey: 'sections.notifications.title',
  },
] as const satisfies readonly SettingsSectionDefinition[];

export const getSettingsSectionDefinition = (
  sectionId: SettingsSectionId,
): SettingsSectionDefinition => {
  const section = SETTINGS_SECTIONS.find((item) => item.id === sectionId);

  if (!section) {
    throw new Error(`Unknown settings section: ${sectionId}`);
  }

  return section;
};
