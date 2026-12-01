import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-125 meetings recording integration contracts', () => {
  it('keeps meetings page and recording-flow hook wiring stable', () => {
    const meetingsPage = readSource('src/pages/dashboard/meeting/list/MeetingsPage.tsx');
    const recordingFlow = readSource('src/pages/dashboard/model/hooks/useRecordingFlow.ts');
    const recordingStartHandler = readSource(
      'src/pages/dashboard/model/hooks/use-recording-flow-start-handler.ts',
    );
    const recordingSaveHandler = readSource(
      'src/pages/dashboard/model/hooks/use-recording-flow-save-handler.ts',
    );
    const recordingDialogs = readSource('src/pages/dashboard/model/modules/recording-flow-dialogs.ts');

    expect(meetingsPage.source).toContain(
      "import { useRecordingFlow } from '@/pages/dashboard/model/hooks/useRecordingFlow';",
    );
    expect(meetingsPage.source).toContain(
      '<StartRecordingModal {...startRecordingModalProps} onCreateProject={handleCreateProject} />',
    );
    expect(meetingsPage.source).toContain('<SaveRecordingModal {...saveRecordingModalProps} />');
    expect(meetingsPage.source).toContain(
      '{screenRecorder.shouldRender && <ScreenRecorder {...screenRecorder.props} />}',
    );
    expect(meetingsPage.source).toContain('openStartRecordingModal');
    expect(meetingsPage.source).toContain('setSelectedProjectForRecording(project.id);');
    expect(meetingsPage.source).toContain('<UnsavedChangesDialog {...errorDialogProps} />');

    expect(recordingFlow.source).toContain("import { useCreateMeeting } from '@/features/meetings';");
    expect(recordingFlow.source).toContain("import { useDeleteMeeting } from '@/features/meetings';");
    expect(recordingFlow.source).toContain("import { useUpdateMeeting } from '@/features/meetings';");
    expect(recordingFlow.source).toContain('buildRecordingDraftPayload');
    expect(recordingFlow.source).toContain('buildCreateMeetingNavigationState');
    expect(recordingFlow.source).toContain('resolveRecordingProject');
    expect(recordingFlow.source).toContain("navigate('/meetings/create', {");
    expect(recordingFlow.source).toContain('useRecordingFlowStartHandler');
    expect(recordingFlow.source).toContain('useRecordingFlowSaveHandler');

    expect(recordingStartHandler.source).toContain('await createMeetingAsync(draftPayload)');
    expect(recordingStartHandler.source).toContain('await updateMeetingAsync(draftMeetingId, {');
    expect(recordingSaveHandler.source).toContain('await deleteMeetingAsync(meetingId);');
    expect(recordingDialogs.source).toContain('open: Boolean(error),');
  });

  it('keeps start/save modal integration contracts for project selection and stop branches', () => {
    const startModal = readSource('src/features/meetings/media/modules/StartRecordingModal/StartRecordingModal.tsx');
    const startModalState = readSource('src/features/meetings/media/model/modules/start-recording-modal-state.ts');
    const saveModal = readSource('src/features/meetings/media/modules/SaveRecordingModal/SaveRecordingModal.tsx');

    expect(startModal.source).toContain("from '../../model/modules/start-recording-modal-state';");
    expect(startModal.source).toContain('resolveSelectedProjectId');
    expect(startModal.source).toContain('buildRecordingProjectSelection');
    expect(startModal.source).toContain('canStartRecording');
    expect(startModal.source).toContain('if (value === CREATE_PROJECT_VALUE) {');
    expect(startModal.source).toContain('onCreateProject?.();');
    expect(startModal.source).toContain(
      'const isStartDisabled = !canStartRecording({ meetingLink, isCreatingMeeting, selectedProjectId });',
    );

    expect(startModalState.source).toContain('export const resolveSelectedProjectId =');
    expect(startModalState.source).toContain('export const buildRecordingProjectSelection =');
    expect(startModalState.source).toContain('export const canStartRecording =');

    expect(saveModal.source).toContain('const handleSave = () => {');
    expect(saveModal.source).toContain('onSave();');
    expect(saveModal.source).toContain('onOpenChange(false);');
    expect(saveModal.source).toContain('const handleDiscard = () => {');
    expect(saveModal.source).toContain('onDiscard();');
  });

  it('keeps recorder capture, auth public API usage, and ws-url config contracts', () => {
    const screenRecorder = readSource('src/features/meetings/media/modules/ScreenRecorder/ScreenRecorder.tsx');
    const wsRecorder = readSource('src/features/meetings/media/model/hooks/use-web-socket-recorder.ts');
    const wsUrl = readSource('src/features/meetings/media/model/modules/meeting-recorder-ws-url.ts');

    expect(screenRecorder.source).toContain(
      "import { useCombinedMediaStream } from '../../model/hooks/use-combined-media-stream';",
    );
    expect(screenRecorder.source).toContain("import { useWebSocketRecorder } from '../../model/hooks/use-web-socket-recorder';");
    expect(screenRecorder.source).toContain('await displayMedia.start();');
    expect(screenRecorder.source).toContain('await combinedMedia.startMicrophone();');
    expect(screenRecorder.source).toContain(
      'await wsRecorder.startRecording(streamForBackend, activeMeetingId);',
    );
    expect(screenRecorder.source).toContain("const message = t('recording.errors.meeting_required');");
    expect(screenRecorder.source).toContain('await wsRecorder.stopRecording();');

    expect(wsRecorder.source).toContain("import { useAuthStore } from '@/features/auth';");
    expect(wsRecorder.source).toContain(
      "import { buildMeetingRecorderWsUrl } from '../modules/meeting-recorder-ws-url';",
    );
    expect(wsRecorder.source).toContain('const accessToken = useAuthStore.getState().access_token;');
    expect(wsRecorder.source).toContain('url = buildMeetingRecorderWsUrl(meetingId, accessToken);');
    expect(wsRecorder.source).not.toContain("from '@/features/auth/model/store/authStore';");

    expect(wsUrl.source).toContain("import { buildWsUrl } from '@/shared/api/ws/build-ws-url';");
    expect(wsUrl.source).toContain("import { resolveWsBaseUrl } from '@/shared/api/ws/resolve-ws-base-url';");
    expect(wsUrl.source).toContain("const MEETING_RECORDER_WS_BASE_PATH = '/ws/meeting';");
    expect(wsUrl.source).toContain('baseUrl: resolveWsBaseUrl(),');
    expect(wsUrl.source).not.toMatch(/wss?:\/\/[^'"]+/);

    expect(
      fs.existsSync(
        path.resolve(repoRoot, 'src/features/meetings/media/meeting-recorder-access-token.auth-adapter.ts'),
      ),
    ).toBe(false);
  });
});
