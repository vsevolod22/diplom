import * as ScrollSpy from '@/shared/ui/ScrollSpy/ScrollSpy';
import { useTranslation } from 'react-i18next';
import { useSettingsHashNavigation } from '../model/hooks/useSettingsHashNavigation';
import { SettingsLanguageSection } from './SettingsLanguageSection/SettingsLanguageSection';
import { SettingsNotificationsSection } from './SettingsNotificationsSection/SettingsNotificationsSection';
import { SettingsProfileForm } from './SettingsProfileSection/SettingsProfileForm';
import { SettingsThemeSection } from './SettingsThemeSection/SettingsThemeSection';
import { SETTINGS_SECTION_IDS } from '../model/constants/settings-sections';
import { SettingsPageSection } from '../ui/SettingsPageSection';
import { SettingsSidebar } from '../ui/SettingsSidebar';

/**
 * Собирает страницу настроек внутри модуля: профиль, интерфейс, язык и уведомления.
 */
export const SettingsPageFeature = () => {
  const { t } = useTranslation('settings');

  useSettingsHashNavigation();

  return (
    <section className="xl:mx-auto flex w-full xl:max-w-300 flex-col gap-10 bg-background px-5 py-5 md:px-10 lg:gap-10 lg:px-12 xl:px-21 lg:py-10">
      <h1 className="font-semibold text-2xl text-text-quaternary leading-7 lg:text-4xl lg:leading-10">
        {t('title')}
      </h1>
      <ScrollSpy.Root offset={96} className="flex flex-col gap-10 lg:flex-row">
        <SettingsSidebar />
        <ScrollSpy.Viewport asChild>
          <main className="flex lg:max-w-158 flex-1 flex-col gap-12">
            <SettingsPageSection sectionId={SETTINGS_SECTION_IDS.profile}>
              <SettingsProfileForm />
            </SettingsPageSection>
            <SettingsThemeSection />
            <SettingsLanguageSection />
            <SettingsNotificationsSection />
          </main>
        </ScrollSpy.Viewport>
      </ScrollSpy.Root>
    </section>
  );
};
