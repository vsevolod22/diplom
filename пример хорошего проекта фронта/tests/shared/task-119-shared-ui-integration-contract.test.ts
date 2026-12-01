import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-119 shared ui integration contracts', () => {
  it('keeps DashboardShell shared primitives as stable page-shell integration boundary', () => {
    const dashboardModulesIndex = readSource('src/features/dashboard/modules/index.ts');
    const dashboardShellIndex = readSource('src/shared/ui/DashboardShell/index.ts');
    const helpCenterView = readSource('src/features/help-center/modules/HelpCenterView/HelpCenterView.tsx');
    const supportModal = readSource('src/features/help-center/modules/SupportModal/SupportModal.tsx');

    expect(dashboardModulesIndex.source).toContain("from '@/shared/ui/DashboardShell';");

    expect(dashboardShellIndex.source).toContain("export { BackButton } from './BackButton';");
    expect(dashboardShellIndex.source).toContain(
      "export { DashboardPageHeader } from './DashboardPageHeader';",
    );
    expect(dashboardShellIndex.source).toContain(
      "export { DashboardPageLayout } from './DashboardPageLayout';",
    );

    expect(helpCenterView.source).toContain(
      "import { DashboardPageHeader, DashboardPageLayout } from '@/shared/ui/DashboardShell';",
    );
    expect(helpCenterView.source).toContain('<DashboardPageLayout');
    expect(helpCenterView.source).toContain('<DashboardPageHeader');

    expect(supportModal.source).toContain(
      "import { DashboardPageHeader, DashboardPageLayout } from '@/shared/ui/DashboardShell';",
    );
    expect(supportModal.source).toContain('<DashboardPageLayout');
    expect(supportModal.source).toContain('<DashboardPageHeader');
  });

  it('keeps help-center support file flow composed from shared FileUpload primitives', () => {
    const supportModalForm = readSource('src/features/help-center/modules/SupportModal/SupportModalForm.tsx');
    const supportFileUpload = readSource('src/features/help-center/ui/SupportFileUpload/SupportFileUpload.tsx');

    expect(supportModalForm.source).toContain('FileUpload,');
    expect(supportModalForm.source).toContain('FileUploadList,');
    expect(supportModalForm.source).toContain('FileUploadTrigger,');
    expect(supportModalForm.source).toContain('<FileUpload');
    expect(supportModalForm.source).toContain('<FileUploadList');
    expect(supportModalForm.source).toContain('<SupportFileUpload');
    expect(supportModalForm.source).toContain('<FileUploadTrigger asChild>');

    expect(supportFileUpload.source).toContain('FileUploadItem,');
    expect(supportFileUpload.source).toContain('FileUploadItemDelete,');
    expect(supportFileUpload.source).toContain('FileUploadItemPreview');
    expect(supportFileUpload.source).toContain('<FileUploadItem');
    expect(supportFileUpload.source).toContain('<FileUploadItemPreview');
    expect(supportFileUpload.source).toContain('<FileUploadItemDelete asChild>');
  });

  it('keeps upload-meeting dialog wired to shared FileUpload dropzone/list/item contracts', () => {
    const uploadMeetingDialog = readSource('src/features/upload-meeting/modules/UploadMeetingDialog/UploadMeetingDialog.tsx');
    const uploadMeetingFileItem = readSource('src/features/upload-meeting/ui/UploadMeetingsFileItem.tsx');

    expect(uploadMeetingDialog.source).toContain('FileUpload,');
    expect(uploadMeetingDialog.source).toContain('FileUploadDropzone,');
    expect(uploadMeetingDialog.source).toContain('FileUploadList,');
    expect(uploadMeetingDialog.source).toContain('FileUploadTrigger,');
    expect(uploadMeetingDialog.source).toContain('<FileUpload');
    expect(uploadMeetingDialog.source).toContain('<FileUploadDropzone');
    expect(uploadMeetingDialog.source).toContain('<FileUploadList>');
    expect(uploadMeetingDialog.source).toContain('<UploadMeetingFileItem');

    expect(uploadMeetingFileItem.source).toContain('FileUploadItem,');
    expect(uploadMeetingFileItem.source).toContain('FileUploadItemDelete,');
    expect(uploadMeetingFileItem.source).toContain('FileUploadItemPreview');
    expect(uploadMeetingFileItem.source).toContain('<FileUploadItem');
    expect(uploadMeetingFileItem.source).toContain('<FileUploadItemPreview');
    expect(uploadMeetingFileItem.source).toContain('<FileUploadItemDelete asChild>');
  });

  it('keeps Editable integrations stable across transcript and time-picker flows', () => {
    const transcriptTab = readSource('src/features/meetings/review/modules/EditReviewTabs/TranscriptTab.tsx');
    const timePicker = readSource('src/shared/ui/TimePicker/TimePicker.tsx');
    const editable = readSource('src/shared/ui/Editable/Editable.tsx');

    expect(transcriptTab.source).toContain("import * as Editable from '@/shared/ui/Editable/Editable';");
    expect(transcriptTab.source).toContain('<Editable.Root');
    expect(transcriptTab.source).toContain('<Editable.Area');
    expect(transcriptTab.source).toContain('<Editable.Input');

    expect(timePicker.source).toContain("import * as Editable from '@/shared/ui/Editable/Editable';");
    expect(timePicker.source).toContain('<Editable.Root');
    expect(timePicker.source).toContain('<Editable.Area');
    expect(timePicker.source).toContain('<Editable.Input');

    expect(editable.source).toContain("from './model/store'");
    expect(editable.source).toContain("from './model/modules/editable-interactions'");
    expect(editable.source).toContain('shouldSubmitEditableOnBlur');
  });

  it('keeps meeting player composition on shared MediaPlayer primitives and exports', () => {
    const meetingVideoPlayer = readSource('src/pages/dashboard/meeting/view/ui/MeetingVideoPlayer.tsx');
    const mediaPlayer = readSource('src/shared/ui/MediaPlayer/MediaPlayer.tsx');

    expect(meetingVideoPlayer.source).toContain("from '@/shared/ui/MediaPlayer/MediaPlayer';");
    expect(meetingVideoPlayer.source).toContain('<MediaPlayer');
    expect(meetingVideoPlayer.source).toContain('<MediaPlayerSeek');
    expect(meetingVideoPlayer.source).toContain('<MediaPlayerVolume');
    expect(meetingVideoPlayer.source).toContain('<MediaPlayerSettings');
    expect(meetingVideoPlayer.source).toContain('<MediaPlayerFullscreen');

    expect(mediaPlayer.source).toContain("export { useStoreSelector as useMediaPlayerStore } from './model';");
    expect(mediaPlayer.source).toContain("export { MediaPlayerRoot as MediaPlayer, MediaPlayerRoot as Root };");
    expect(mediaPlayer.source).toContain("export { useMediaSelector as useMediaPlayer } from 'media-chrome/react/media-store';");
  });

  it('keeps animate-ui progress -> counting-number -> shared in-view hook boundary chain', () => {
    const progress = readSource('src/shared/ui/animate-ui/primitives/base/progress.tsx');
    const countingNumber = readSource('src/shared/ui/animate-ui/primitives/texts/counting-number.tsx');

    expect(progress.source).toContain(
      "from '@/shared/ui/animate-ui/primitives/texts/counting-number';",
    );
    expect(progress.source).toContain('<CountingNumber');

    expect(countingNumber.source).toContain(
      "import { useIsInView, type UseIsInViewOptions } from '@/shared/hooks/useIsInView/useIsInView';",
    );
    expect(countingNumber.source).toContain('const { ref: localRef, isInView } = useIsInView(');
  });

  it('keeps root shared ui barrel public exports required by current integrations', () => {
    const sharedUiIndex = readSource('src/shared/ui/index.ts');

    expect(sharedUiIndex.source).toContain("export { Editable } from './Editable/Editable';");
    expect(sharedUiIndex.source).toContain("export * from './FileUpload/FileUpload';");
    expect(sharedUiIndex.source).toContain("export * from './TimePicker/TimePicker';");
    expect(sharedUiIndex.source).toContain("export * from './UnsavedChangesDialog/UnsavedChangesDialog';");
    expect(sharedUiIndex.source).toContain("export * from './Scroller/Scroller';");
  });
});
