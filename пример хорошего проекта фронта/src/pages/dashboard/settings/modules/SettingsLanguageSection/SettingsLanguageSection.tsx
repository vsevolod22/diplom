import { useLanguage } from '@/shared/hooks';
import { SETTINGS_SECTION_IDS } from '../../model/constants/settings-sections';
import { LanguageRadioGroup } from '../../ui/LanguageRadioGroup';
import { SettingsPageSection } from '../../ui/SettingsPageSection';

/**
 * Отрисовывает секцию выбора языка интерфейса.
 */
export const SettingsLanguageSection = () => {
  const { language, changeLanguage } = useLanguage();

  return (
    <SettingsPageSection sectionId={SETTINGS_SECTION_IDS.language}>
      <LanguageRadioGroup value={language} onChange={changeLanguage} />
    </SettingsPageSection>
  );
};
