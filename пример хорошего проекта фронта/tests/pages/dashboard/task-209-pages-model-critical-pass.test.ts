import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');

const readSource = (relativePath: string): string =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

const countLines = (source: string): number => source.replace(/\n$/, '').split('\n').length;

describe('TASK-209 pages model critical pass', () => {
  const targetHooks = [
    'src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts',
    'src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts',
    'src/pages/dashboard/model/hooks/useRecordingFlow.ts',
    'src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts',
    'src/pages/dashboard/company/model/hooks/use-company-page-model.ts',
    'src/pages/dashboard/meeting/settings/model/hooks/use-meeting-settings-page-model.ts',
  ];

  it('keeps all target pages model hooks within <=200 LOC', () => {
    for (const filePath of targetHooks) {
      const source = readSource(filePath);
      expect(countLines(source)).toBeLessThanOrEqual(200);
    }
  });

  it('extracts heavy orchestration from recording/details hooks into model modules', () => {
    const recordingFlow = readSource('src/pages/dashboard/model/hooks/useRecordingFlow.ts');
    const recordingStartHandler = readSource('src/pages/dashboard/model/hooks/use-recording-flow-start-handler.ts');
    const recordingSaveHandler = readSource('src/pages/dashboard/model/hooks/use-recording-flow-save-handler.ts');
    const recordingDialogs = readSource('src/pages/dashboard/model/modules/recording-flow-dialogs.ts');
    const meetingDetails = readSource('src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts');
    const meetingDetailsMapper = readSource(
      'src/pages/dashboard/meeting/view/model/modules/meeting-details-mapper.ts',
    );

    expect(recordingFlow).toContain("from '@/pages/dashboard/model/modules/recording-flow';");
    expect(recordingFlow).toContain('buildRecordingDraftPayload');
    expect(recordingFlow).toContain('resolveRecordingProject');
    expect(recordingFlow).toContain('useRecordingFlowStartHandler');
    expect(recordingFlow).toContain('useRecordingFlowSaveHandler');

    expect(recordingStartHandler).toContain('export const useRecordingFlowStartHandler');
    expect(recordingSaveHandler).toContain('export const useRecordingFlowSaveHandler');
    expect(recordingDialogs).toContain('export const buildScreenRecorderModel');

    expect(meetingDetails).toContain('../modules/meeting-details-mapper');
    expect(meetingDetails).toContain('const { companyId } = normalizeMeetingAccess(payload);');
    expect(meetingDetailsMapper).toContain('export const mapMembersToParticipants');
    expect(meetingDetailsMapper).toContain('export const buildRecording =');
  });

  it('keeps type extraction near create/upload/settings/company hooks', () => {
    const createModel = readSource('src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts');
    const uploadModel = readSource('src/pages/dashboard/meeting/upload/model/hooks/use-create-meetings-page-upload-model.ts');
    const settingsModel = readSource('src/pages/dashboard/meeting/settings/model/hooks/use-meeting-settings-page-model.ts');
    const companyModel = readSource('src/pages/dashboard/company/model/hooks/use-company-page-model.ts');

    expect(createModel).toContain("from './use-create-meetings-page-create-model.types';");
    expect(uploadModel).toContain("from './use-create-meetings-page-upload-model.types';");
    expect(settingsModel).toContain("from './use-meeting-settings-page-model.types';");
    expect(companyModel).toContain("from './use-company-page-model.types';");
  });
});
