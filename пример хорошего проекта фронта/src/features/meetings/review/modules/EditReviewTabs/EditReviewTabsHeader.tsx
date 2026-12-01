import { useIsMobile } from '@/shared/hooks';
import { Button, TabsList, TabsTrigger } from '@/shared/ui';
import { Pencil } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { EditReviewTabsHeaderProps } from './EditReviewTabs';

const TAB_TRIGGER_CLASS =
  'h-auto rounded-none border-b-2 border-transparent bg-transparent px-0 pb-2 pt-0 text-base font-medium text-text-secondary transition-colors data-[state=active]:border-text-tertiary data-[state=active]:text-text-tertiary';

/**
 * Рендерит шапку вкладок review и кнопку входа в режим редактирования.
 * @returns Узел с `TabsTrigger` и опциональным action-контролом для edit-mode.
 */
export const EditReviewTabsHeader = ({
  activeTab,
  isEditing,
  hasEditPermission,
  forceEditing,
  startEditing,
  saveChanges,
  renderHeader,
}: EditReviewTabsHeaderProps) => {
  const { t } = useTranslation('meetings');
  const isXs = useIsMobile(640);

  const tabsList = useMemo(
    () => (
      <TabsList className="flex h-auto flex-wrap gap-4 bg-transparent p-0">
        <TabsTrigger value="summary" className={TAB_TRIGGER_CLASS}>
          {t('edit_review.tabs.summary')}
        </TabsTrigger>
        <TabsTrigger value="transcript" className={TAB_TRIGGER_CLASS}>
          {t('edit_review.tabs.transcript')}
        </TabsTrigger>
        <TabsTrigger value="todo" className={TAB_TRIGGER_CLASS}>
          {t('edit_review.tabs.todo')}
        </TabsTrigger>
      </TabsList>
    ),
    [t],
  );

  if (renderHeader) {
    return renderHeader({
      tabsList,
      activeTab,
      isEditing,
      canUseEditing: hasEditPermission && !forceEditing,
      startEditing,
      saveChanges,
    });
  }

  return (
    <div className="flex flex-wrap items-end justify-between border-fill-quaternary border-b">
      <div className="flex items-center gap-3">
        {tabsList}
        {!isXs && hasEditPermission && !forceEditing && !isEditing && (
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={startEditing}>
            <Pencil className="h-4 w-4 text-text-secondary" />
            <span className="sr-only">{t('edit_review.actions.edit_summary')}</span>
          </Button>
        )}
      </div>
    </div>
  );
};
