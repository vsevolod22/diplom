import { SegmentedTabs } from '@/shared/ui';
import { useTranslation } from 'react-i18next';
import type { ProjectTab } from '../model/types';

export interface ProjectTabItem {
  value: ProjectTab;
  label: string;
}

interface ProjectsTabsProps {
  activeTab: ProjectTab;
  onTabChange: (tab: ProjectTab) => void;
  tabs?: ProjectTabItem[];
}

/**
 * Переключает табы списка проектов и поддерживает пользовательский набор вкладок.
 * @param activeTab Текущий выбранный таб.
 * @param onTabChange Колбэк смены таба.
 * @returns JSX набора кнопок с табами проектов.
 */
export const ProjectsTabs = ({ activeTab, onTabChange, tabs }: ProjectsTabsProps) => {
  const { t } = useTranslation('project');
  const resolvedTabs =
    tabs ??
    ([
      { value: 'new', label: t('tabs.new') },
      { value: 'all', label: t('tabs.all') },
      { value: 'archive', label: t('tabs.archive') },
    ] satisfies ProjectTabItem[]);

  return <SegmentedTabs activeValue={activeTab} items={resolvedTabs} onValueChange={onTabChange} />;
};
