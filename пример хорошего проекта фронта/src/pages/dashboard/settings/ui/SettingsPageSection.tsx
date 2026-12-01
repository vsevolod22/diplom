import * as ScrollSpy from '@/shared/ui/ScrollSpy/ScrollSpy';
import { cn } from '@/shared/utils';
import { useTranslation } from 'react-i18next';
import { getSettingsSectionDefinition } from '../model/constants/settings-sections';
import type { SettingsSectionId } from '../model/types/settings-page';

interface SettingsPageSectionProps {
  sectionId: SettingsSectionId;
  children: React.ReactNode;
  className?: string;
}

/**
 * Общий каркас секции настроек: ScrollSpy-якорь, заголовок и контейнер содержимого.
 */
export const SettingsPageSection = ({ sectionId, children, className }: SettingsPageSectionProps) => {
  const { t } = useTranslation('settings');
  const section = getSettingsSectionDefinition(sectionId);

  return (
    <ScrollSpy.Section value={sectionId} className={cn('scroll-mt-24', className)}>
      <section id={sectionId} className={cn('flex scroll-mt-24 flex-col gap-6')}>
        <h2 className="font-semibold text-lg text-text-primary uppercase leading-normal">
          {t(section.titleKey)}
        </h2>
        {children}
      </section>
    </ScrollSpy.Section>
  );
};
