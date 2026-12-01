import { ProjectIntegrationsTab } from '@/features/integrations';
import type { ProjectDTO } from '@/shared/api/kubb/types';
import type { RefObject } from 'react';
import type { ProjectAboutTabHandle, SettingsTab } from './types/settings.types';
import { ProjectAboutTab } from './ProjectAboutTab';
import { ProjectAccessTab } from './ProjectAccessTab';

interface AboutTabProps {
  ref: RefObject<ProjectAboutTabHandle | null>;
  canEdit: boolean;
  onLoadingChange: (isLoading: boolean) => void;
  onDirtyChange: (isDirty: boolean) => void;
}

interface ProjectSettingsTabPanelProps {
  activeTab: SettingsTab;
  projectId: string;
  project: ProjectDTO | undefined;
  aboutTab: AboutTabProps;
  hasElevatedSettingsAccess: boolean;
  effectiveRole: string | null;
}

export const ProjectSettingsTabPanel = ({
  activeTab,
  projectId,
  project,
  aboutTab,
  hasElevatedSettingsAccess,
  effectiveRole,
}: ProjectSettingsTabPanelProps) => {
  if (activeTab === 'about' && project) {
    return (
      <ProjectAboutTab
        ref={aboutTab.ref}
        projectId={projectId}
        project={project}
        onLoadingChange={aboutTab.onLoadingChange}
        onDirtyChange={aboutTab.onDirtyChange}
        readOnly={!aboutTab.canEdit}
      />
    );
  }

  if (activeTab === 'access') {
    return <ProjectAccessTab projectId={projectId} creatorId={project?.creator_id ?? null} />;
  }

  if (activeTab === 'integrations') {
    return (
      <ProjectIntegrationsTab
        projectId={projectId}
        currentUserRole={hasElevatedSettingsAccess ? 'admin' : effectiveRole}
      />
    );
  }

  return null;
};
