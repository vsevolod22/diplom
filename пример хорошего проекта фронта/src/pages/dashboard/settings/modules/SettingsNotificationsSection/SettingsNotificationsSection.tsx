import { SettingsNotificationsSection as NotificationsFeatureSection } from '@/features/notifications';
import { SETTINGS_SECTION_IDS } from '../../model/constants/settings-sections';
import { SettingsPageSection } from '../../ui/SettingsPageSection';

/**
 * Оборачивает feature уведомлений в секцию страницы настроек.
 */
export const SettingsNotificationsSection = () => {
  return (
    <SettingsPageSection sectionId={SETTINGS_SECTION_IDS.notifications}>
      <NotificationsFeatureSection />
    </SettingsPageSection>
  );
};
