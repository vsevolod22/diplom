import type { Dispatch, SetStateAction } from 'react';
import type { RecordingProjectOption } from './recording-flow';

interface BuildScreenRecorderModelOptions {
  isRecordingModalOpen: boolean;
  isRecording: boolean;
  meetingId: string | null;
  onStop: () => void;
  onError: (error: string) => void;
  onReady: Dispatch<SetStateAction<((options?: { meetingId?: string }) => Promise<void>) | null>>;
  enableMicrophone: boolean;
}

interface BuildStartRecordingModalPropsOptions {
  isOpen: boolean;
  setIsOpen: Dispatch<SetStateAction<boolean>>;
  onStartRecording: (meetingLink: string, project: { id: string | null; title: string | null }) => Promise<void>;
  projectOptions: RecordingProjectOption[];
  projectsLoading: boolean;
  defaultProjectId: string | null;
}

interface BuildSaveRecordingModalPropsOptions {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: () => void;
  onDiscard: () => void;
}

interface BuildErrorDialogPropsOptions {
  error: string | null;
  onConfirm: () => void;
  confirmLabel: string;
}

export const buildScreenRecorderModel = ({
  isRecordingModalOpen,
  isRecording,
  meetingId,
  onStop,
  onError,
  onReady,
  enableMicrophone,
}: BuildScreenRecorderModelOptions) => ({
  shouldRender: isRecordingModalOpen || isRecording,
  props: {
    isRecording,
    onStop,
    onError,
    onReady: (startFn: (options?: { meetingId?: string }) => Promise<void>) => onReady(() => startFn),
    meetingId: meetingId ?? undefined,
    enableMicrophone,
  },
});

export const buildStartRecordingModalProps = ({
  isOpen,
  setIsOpen,
  onStartRecording,
  projectOptions,
  projectsLoading,
  defaultProjectId,
}: BuildStartRecordingModalPropsOptions) => ({
  open: isOpen,
  onOpenChange: setIsOpen,
  onStartRecording,
  projects: projectOptions,
  isProjectsLoading: projectsLoading,
  defaultProjectId,
});

export const buildSaveRecordingModalProps = ({
  isOpen,
  onOpenChange,
  onSave,
  onDiscard,
}: BuildSaveRecordingModalPropsOptions) => ({
  open: isOpen,
  onOpenChange,
  onSave,
  onDiscard,
});

export const buildRecordingErrorDialogProps = ({ error, onConfirm, confirmLabel }: BuildErrorDialogPropsOptions) => ({
  open: Boolean(error),
  title: error ?? '',
  onConfirm,
  onCancel: onConfirm,
  confirmLabel,
  showCancelButton: false,
});
