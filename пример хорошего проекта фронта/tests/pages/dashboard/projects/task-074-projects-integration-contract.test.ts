import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../../../');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-074 projects integration contracts on key pages', () => {
  it('projects list page composes feature dialogs and view through page model', () => {
    const projectsPage = readSource('src/pages/dashboard/projects/ProjectsPage.tsx');

    expect(projectsPage.source).toContain(
      "import { CreateProjectDialog, ProjectSettingsDialog } from '@/features/projects';",
    );
    expect(projectsPage.source).toContain("import { useProjectsPageModel } from './model/useProjectsPageModel';");
    expect(projectsPage.source).toContain('<CreateProjectDialog modal={false} {...createProjectDialogProps} />');
    expect(projectsPage.source).toContain('{settingsDialogProps && <ProjectSettingsDialog {...settingsDialogProps} />}');
    expect(projectsPage.source).toContain('const shouldHideContent = isMobile && (createProjectDialogProps.open || settingsDialogProps?.open);');
    expect(projectsPage.source).toContain('<ProjectsView {...viewProps} />');
  });

  it('projects page model keeps navigation and refetch synchronization contracts', () => {
    const model = readSource('src/pages/dashboard/projects/model/useProjectsPageModel.ts');

    expect(model.source).toContain("import { useDeleteProject, useListProjects } from '@/features/projects';");
    expect(model.source).toContain('navigate(`/projects/${projectId}`);');
    expect(model.source).toContain('deleteProject(projectId);');
    expect(model.source).toContain('setTimeout(() => refetch(), 500);');

    expect(model.source).toContain('onOpenChange: (open: boolean) => {');
    expect(model.source).toContain('if (!open) {');
    expect(model.source).toContain('refetch();');
    expect(model.source).toContain('onProjectCreated: () => {');
    expect(model.source).toContain('void refetch();');

    expect(model.source).toContain('onDeleteSuccess: () => {');
    expect(model.source).toContain('setSettingsProjectId(null);');
    expect(model.source).toContain('settingsDialogProps');
  });

  it('project details page preserves settings/delete/create integration behavior', () => {
    const detailsPage = readSource('src/pages/dashboard/project-details/ProjectDetailsPage.tsx');

    expect(detailsPage.source).toContain(
      "import { CreateProjectDialog } from '@/features/projects';",
    );
    expect(detailsPage.source).toContain("import { ProjectSettingsDialog } from '@/features/projects';");
    expect(detailsPage.source).toContain("import { useProjectUsers } from '@/features/projects';");

    expect(detailsPage.source).toContain("const handleDeleteSuccess = () => {");
    expect(detailsPage.source).toContain("navigate('/projects');");
    expect(detailsPage.source).toContain('useProjectUsers(projectId ?? undefined, undefined, Boolean(projectId));');

    expect(detailsPage.source).toContain('<CreateProjectDialog');
    expect(detailsPage.source).toContain('onSuccess={(createdProject) => {');
    expect(detailsPage.source).toContain('setSelectedProjectForRecording(createdProject.id);');
    expect(detailsPage.source).toContain('void refetchProjects?.();');

    expect(detailsPage.source).toContain('<ProjectSettingsDialog');
    expect(detailsPage.source).toContain('defaultTab={settingsDefaultTab}');
    expect(detailsPage.source).toContain('onDeleteSuccess={handleDeleteSuccess}');
  });
});
