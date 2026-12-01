import { useTheme } from '@/shared/hooks';
import { Scroller } from '@/shared/ui';
import { RadioGroup } from '@/shared/ui/RadioGroup/RadioGroup';
import { useTranslation } from 'react-i18next';
import { SETTINGS_SECTION_IDS } from '../../model/constants/settings-sections';
import { SETTINGS_THEME_OPTIONS } from '../../model/constants/settings-theme';
import { SettingsPageSection } from '../../ui/SettingsPageSection';
import { ThemeCard } from '../../ui/ThemeCard';

/**
 * Отрисовывает секцию выбора темы интерфейса.
 */
export const SettingsThemeSection = () => {
  const { t } = useTranslation('settings');
  const { setTheme, theme } = useTheme();

  return (
    <SettingsPageSection sectionId={SETTINGS_SECTION_IDS.interface}>
      <RadioGroup value={theme} onValueChange={setTheme}>
        <Scroller
          orientation="horizontal"
          className="flex w-full min-w-0 gap-5 overflow-x-auto pb-2 md:gap-7"
        >
          {SETTINGS_THEME_OPTIONS.map((option) => (
            <ThemeCard
              key={option.theme}
              theme={option.theme}
              label={t(option.labelKey)}
              isSelected={theme === option.theme}
              onSelect={() => setTheme(option.theme)}
            />
          ))}
        </Scroller>
      </RadioGroup>
    </SettingsPageSection>
  );
};
