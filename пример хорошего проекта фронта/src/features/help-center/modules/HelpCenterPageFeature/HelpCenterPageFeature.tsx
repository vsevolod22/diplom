import { Button } from '@/shared/ui';
import { DashboardPageHeader, DashboardPageLayout } from '@/shared/ui/DashboardShell';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { HELP_CENTER_FAQ_TOPICS } from '../../model/constants/faq';
import { selectHelpCenterOpenSupport } from '../../model/store/selectors';
import { useHelpCenterFlowStore } from '../../model/store/store';
import { FAQAccordion } from '../../ui/FAQAccordion/FAQAccordion';
import { HelpCenterSearch } from '../../ui/HelpCenterSearch/HelpCenterSearch';
import { SupportModal } from '../SupportModal/SupportModal';
import { localizeHelpCenterFaqTopics } from '../../model/utils/localize-help-center-faq-topics';
import { filterHelpCenterFaqTopics } from '../../model/utils/filter-help-center-faq-topics';

/**
 * Собирает help center внутри feature-модуля и оставляет route-level страницу тонкой.
 */
export const HelpCenterPageFeature = () => {
  const { i18n, t } = useTranslation('help-center');
  const navigate = useNavigate();
  const openSupport = useHelpCenterFlowStore(selectHelpCenterOpenSupport);

  const [searchValue, setSearchValue] = useState('');
  const localizedTopics = useMemo(
    () => localizeHelpCenterFaqTopics(HELP_CENTER_FAQ_TOPICS, t),
    [i18n.language, t],
  );
  const filteredTopics = useMemo(
    () => filterHelpCenterFaqTopics(localizedTopics, searchValue),
    [localizedTopics, searchValue],
  );
  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }

    navigate('/');
  };

  return (
    <DashboardPageLayout>
      <DashboardPageHeader
        title={<span className="font-semibold text-4xl">{t('page.support_title')}</span>}
        onBack={handleBack}
        actions={<Button onClick={openSupport}>{t('header.contact')}</Button>}
      />
      <div className="flex flex-col gap-7">
        <HelpCenterSearch value={searchValue} onValueChange={setSearchValue} />
        {filteredTopics.length > 0 ? (
          filteredTopics.map((topic) => (
            <section key={topic.id} className="flex flex-col gap-3">
              <p className="text-base font-semibold text-text-tertiary">{topic.title}</p>
              <FAQAccordion items={topic.items} />
            </section>
          ))
        ) : (
          <FAQAccordion />
        )}
      </div>
      <SupportModal />
    </DashboardPageLayout>
  );
};
