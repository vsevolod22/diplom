import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const settingsDialogPath = path.resolve(
  repoRoot,
  'src/features/meetings/form/modules/MeetingDialogs/MeetingSettingsDialog.tsx',
);
const meetingBasicInfoPath = path.resolve(
  repoRoot,
  'src/features/meetings/form/ui/MeetingForm/MeetingBasicInfo.tsx',
);
const meetingFormActionsPath = path.resolve(
  repoRoot,
  'src/features/meetings/form/ui/MeetingForm/MeetingFormActions.tsx',
);
const meetingFormShellPath = path.resolve(
  repoRoot,
  'src/features/meetings/form/ui/MeetingFormShell/MeetingFormShell.tsx',
);
const meetingFormShellSkeletonPath = path.resolve(
  repoRoot,
  'src/features/meetings/form/ui/MeetingFormShell/MeetingFormShellSkeleton.tsx',
);
const meetingRecorderPath = path.resolve(repoRoot, 'src/features/meetings/media/modules/MeetingRecorder/MeetingRecorder.tsx');
const recordingPreviewPath = path.resolve(
  repoRoot,
  'src/features/meetings/media/ui/RecordingVideoPreview/RecordingVideoPreview.tsx',
);
const saveRecordingModalPath = path.resolve(
  repoRoot,
  'src/features/meetings/media/modules/SaveRecordingModal/SaveRecordingModal.tsx',
);
const screenRecorderPath = path.resolve(repoRoot, 'src/features/meetings/media/modules/ScreenRecorder/ScreenRecorder.tsx');
const screenRecorderHelpersPath = path.resolve(
  repoRoot,
  'src/features/meetings/media/modules/ScreenRecorder/ScreenRecorder.helpers.ts',
);
const todoDueDatePickerPath = path.resolve(
  repoRoot,
  'src/features/meetings/todo/ui/TodoDueDatePicker/TodoDueDatePicker.tsx',
);

const readSource = (filePath: string): string => fs.readFileSync(filePath, 'utf8');
const lineCount = (source: string): number => source.split('\n').length;

describe('TASK-205 meetings forms/dialogs internal decomposition', () => {
  it('keeps target TSX files within pragmatic LOC budgets after inlining props types', () => {
    const settingsDialogSource = readSource(settingsDialogPath);
    const meetingBasicInfoSource = readSource(meetingBasicInfoPath);
    const meetingFormShellSource = readSource(meetingFormShellPath);
    const meetingRecorderSource = readSource(meetingRecorderPath);
    const screenRecorderSource = readSource(screenRecorderPath);

    expect(lineCount(settingsDialogSource)).toBeLessThanOrEqual(220);
    expect(lineCount(meetingBasicInfoSource)).toBeLessThanOrEqual(220);
    expect(lineCount(meetingFormShellSource)).toBeLessThanOrEqual(200);
    expect(lineCount(meetingRecorderSource)).toBeLessThanOrEqual(200);
    expect(lineCount(screenRecorderSource)).toBeLessThanOrEqual(200);
  });

  it('держит settings и form prop contracts рядом с компонентами', () => {
    const settingsDialogSource = readSource(settingsDialogPath);
    const meetingBasicInfoSource = readSource(meetingBasicInfoPath);

    expect(settingsDialogSource).toContain('export interface MeetingSettingsDialogProps');
    expect(settingsDialogSource).toContain('trigger?: ReactNode;');

    expect(meetingBasicInfoSource).toContain('export interface MeetingBasicInfoProps');
    expect(meetingBasicInfoSource).toContain('export type MeetingProjectOption =');
    expect(meetingBasicInfoSource).toContain('Control<MeetingFormValues>');
  });

  it('держит forms, recording dialogs и todo picker prop contracts рядом с компонентами', () => {
    const meetingFormActionsSource = readSource(meetingFormActionsPath);
    const meetingFormShellSource = readSource(meetingFormShellPath);
    const meetingFormShellSkeletonSource = readSource(meetingFormShellSkeletonPath);
    const meetingRecorderSource = readSource(meetingRecorderPath);
    const recordingPreviewSource = readSource(recordingPreviewPath);
    const saveRecordingModalSource = readSource(saveRecordingModalPath);
    const screenRecorderSource = readSource(screenRecorderPath);
    const screenRecorderHelpersSource = readSource(screenRecorderHelpersPath);
    const todoDueDatePickerSource = readSource(todoDueDatePickerPath);

    expect(meetingFormActionsSource).toContain('export interface MeetingFormActionsProps');
    expect(meetingFormActionsSource).toContain('cancelVariant?');

    expect(meetingFormShellSource).toContain('export interface MeetingFormShellProps');
    expect(meetingFormShellSkeletonSource).toContain('interface MeetingFormShellSectionCardProps');
    expect(meetingFormShellSkeletonSource).toContain('interface MeetingFormShellSkeletonFieldProps');

    expect(meetingRecorderSource).not.toContain('const [meetingLink, setMeetingLink]');

    expect(recordingPreviewSource).toContain('export interface RecordingVideoPreviewProps');
    expect(recordingPreviewSource).toContain('videoRef: RefObject<HTMLVideoElement>;');

    expect(saveRecordingModalSource).toContain('export interface SaveRecordingModalProps');
    expect(saveRecordingModalSource).toContain('onDiscard: () => void;');

    expect(screenRecorderSource).toContain("from './ScreenRecorder.helpers';");
    expect(screenRecorderHelpersSource).toContain('const hasTrackableMediaStream =');
    expect(screenRecorderHelpersSource).toContain(
      'export { hasTrackableMediaStream, logRecorderStreamTracks, reportRecorderAudioTracks };',
    );

    expect(todoDueDatePickerSource).toContain('export interface TodoDueDatePickerProps');
    expect(todoDueDatePickerSource).toContain('onChange?: (value: string | null) => void;');
  });
});
