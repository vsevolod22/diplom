import { DialogHeader, DialogTitle } from '@/shared/ui';
import { useTranslation } from 'react-i18next';
import { ProjectSettingsDialogFooter } from './ui/ProjectSettingsDialogFooter';
import { ProjectSettingsSkeleton } from './ui/ProjectSettingsSkeleton';
import { SettingsNavigation } from './ui/SettingsNavigation';
import type { ProjectSettingsNavigationItem, SettingsTab } from './types/settings.types';
import type { ProjectDTO } from '@/shared/api/kubb/types';
import type { RefObject } from 'react';
import type { ProjectAboutTabHandle } from './types/settings.types';
import { ProjectSettingsTabPanel } from './ProjectSettingsTabPanel';

interface AboutTabProps {
  ref: RefObject<ProjectAboutTabHandle | null>;
  canEdit: boolean;
  hasUnsavedChanges: boolean;
  isSaving: boolean;
  onLoadingChange: (isLoading: boolean) => void;
  onDirtyChange: (isDirty: boolean) => void;
  onSave: () => void;
}

interface ProjectSettingsDialogContentProps {
  activeTab: SettingsTab;
  isMobile: boolean;
  projectId: string;
  project: ProjectDTO | undefined;
  showAboutSkeleton: boolean;
  navigationItems: ProjectSettingsNavigationItem[];
  canDeleteProject: boolean;
  onDeleteClick: () => void;
  aboutTab: AboutTabProps;
  hasElevatedSettingsAccess: boolean;
  effectiveRole: string | null;
}

export const ProjectSettingsDialogContent = ({
  activeTab,
  isMobile,
  projectId,
  project,
  showAboutSkeleton,
  navigationItems,
  canDeleteProject,
  onDeleteClick,
  aboutTab,
  hasElevatedSettingsAccess,
  effectiveRole,
}: ProjectSettingsDialogContentProps) => {
  const { t } = useTranslation(['project', 'global']);

  if (showAboutSkeleton) {
    return <ProjectSettingsSkeleton />;
  }

  return (
    <>
      <div className="flex h-full w-full flex-col overflow-hidden min-h-0">
        <DialogHeader className="px-4 py-8">
          {isMobile ? (
            <h1 className="font-inter text-3xl font-semibold leading-8 text-text-quaternary">{t('settings.title')}</h1>
          ) : (
            <DialogTitle className="font-inter text-3xl font-semibold leading-8 text-text-quaternary">
              {t('settings.title')}
            </DialogTitle>
          )}
        </DialogHeader>
        <div className="flex flex-1 flex-col gap-0 overflow-hidden md:flex-row md:min-h-0">
          <SettingsNavigation
            variant="sidebar"
            items={navigationItems}
            activeId={activeTab}
            onDeleteClick={canDeleteProject ? onDeleteClick : undefined}
          />
          <div className="flex flex-1 flex-col min-h-0 w-full">
            <SettingsNavigation
              variant="tabs"
              items={navigationItems}
              activeId={activeTab}
              onDeleteClick={canDeleteProject ? onDeleteClick : undefined}
              deleteLabel={t('settings.delete')}
            />
            <div className="flex-1 overflow-y-auto p-4 md:p-8 md:pt-4 min-h-0">
              <ProjectSettingsTabPanel
                activeTab={activeTab}
                projectId={projectId}
                project={project}
                aboutTab={aboutTab}
                hasElevatedSettingsAccess={hasElevatedSettingsAccess}
                effectiveRole={effectiveRole}
              />
            </div>
          </div>
        </div>
      </div>
      {activeTab === 'about' && aboutTab.canEdit ? (
        <ProjectSettingsDialogFooter
          onSave={aboutTab.onSave}
          saveLabel={t('global:common.save')}
          disabled={!aboutTab.hasUnsavedChanges || aboutTab.isSaving}
          isLoading={aboutTab.isSaving}
          loadingLabel={t('settings.saving')}
        />
      ) : null}
    </>
  );
};
