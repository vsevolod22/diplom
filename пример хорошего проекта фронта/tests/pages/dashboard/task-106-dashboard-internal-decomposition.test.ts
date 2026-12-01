import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');

const readSource = (relativePath: string): string =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

describe('TASK-106 dashboard pages internal decomposition', () => {
  it('uses a shared recording-flow hook entrypoint across key dashboard pages', () => {
    const mainPageSource = readSource('src/pages/dashboard/main/MainPage.tsx');
    const meetingsPageSource = readSource('src/pages/dashboard/meeting/list/MeetingsPage.tsx');
    const detailsPageSource = readSource('src/pages/dashboard/project-details/ProjectDetailsPage.tsx');
    const compatibilityHookSource = readSource('src/pages/dashboard/main/model/hooks/useRecordingFlow.ts');

    expect(mainPageSource).toContain(
      "import { useRecordingFlow } from '@/pages/dashboard/model/hooks/useRecordingFlow';",
    );
    expect(meetingsPageSource).toContain(
      "import { useRecordingFlow } from '@/pages/dashboard/model/hooks/useRecordingFlow';",
    );
    expect(detailsPageSource).toContain(
      "import { useRecordingFlow } from '@/pages/dashboard/model/hooks/useRecordingFlow';",
    );
    expect(compatibilityHookSource).toContain("export { useRecordingFlow } from '../../../model/hooks/useRecordingFlow';");
  });

  it('delegates meetings recording orchestration to shared hook instead of local mutations', () => {
    const meetingsPageSource = readSource('src/pages/dashboard/meeting/list/MeetingsPage.tsx');

    expect(meetingsPageSource).toContain('} = useRecordingFlow({');
    expect(meetingsPageSource).not.toContain('useCreateMeeting');
    expect(meetingsPageSource).not.toContain('useDeleteMeeting');
    expect(meetingsPageSource).not.toContain('useUpdateMeeting');
    expect(meetingsPageSource).not.toContain('const [isRecordingModalOpen, setIsRecordingModalOpen]');
    expect(meetingsPageSource).toContain('<StartRecordingModal {...startRecordingModalProps} onCreateProject={handleCreateProject} />');
    expect(meetingsPageSource).toContain('<UnsavedChangesDialog {...errorDialogProps} />');
  });

  it('extracts reusable recording helpers into dashboard model/modules', () => {
    const sharedHookSource = readSource('src/pages/dashboard/model/hooks/useRecordingFlow.ts');
    const sharedHelpersSource = readSource('src/pages/dashboard/model/modules/recording-flow.ts');

    expect(sharedHookSource).toContain("from '@/pages/dashboard/model/modules/recording-flow';");
    expect(sharedHookSource).toContain('buildRecordingDraftPayload');
    expect(sharedHookSource).toContain('resolveRecordingProject');
    expect(sharedHelpersSource).toContain('export const buildRecordingDraftPayload');
    expect(sharedHelpersSource).toContain('export const buildCreateMeetingNavigationState');
  });
});
