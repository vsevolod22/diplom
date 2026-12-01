import { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { useCreateMeeting, useDeleteMeeting, useUpdateMeeting } from '@/features/meetings';
import {
  buildCreateMeetingNavigationState,
  buildRecordingDraftPayload,
  resolveRecordingProject,
  type RecordingProject,
} from './model/recording-flow';
import {
  buildRecordingErrorDialogProps,
  buildSaveRecordingModalProps,
  buildScreenRecorderModel,
  buildStartRecordingModalProps,
} from './model/recording-flow-dialogs';
import { useRecordingFlowSaveHandler } from './use-recording-flow-save-handler';
import { useRecordingFlowStartHandler } from './use-recording-flow-start-handler';
import type { NavigateCreatePayload, RecordingFlowOptions } from './useRecordingFlow.types';

export const useRecordingFlow = ({ projectOptions, projectsLoading = false }: RecordingFlowOptions) => {
  const { t } = useTranslation('main');
  const navigate = useNavigate();

  const { createMeetingAsync } = useCreateMeeting();
  const { deleteMeetingAsync } = useDeleteMeeting();
  const { updateMeetingAsync } = useUpdateMeeting();

  const [isRecordingModalOpen, setIsRecordingModalOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [startScreenCapture, setStartScreenCapture] = useState<
    ((options?: { meetingId?: string }) => Promise<void>) | null
  >(null);
  const [currentMeetingLink, setCurrentMeetingLink] = useState('');
  const [currentMeetingId, setCurrentMeetingId] = useState<string | null>(null);
  const meetingIdRef = useRef<string | null>(null);
  const [currentProject, setCurrentProject] = useState<RecordingProject | null>(null);
  const [recordingStartTime, setRecordingStartTime] = useState<Date | null>(null);
  const [selectedProjectForRecording, setSelectedProjectForRecording] = useState<string | null>(null);
  const enableMicrophone = true;

  const navigateToCreateMeeting = useCallback(
    (payload: NavigateCreatePayload) => {
      navigate('/meetings/create', { state: buildCreateMeetingNavigationState(payload) });
    },
    [navigate],
  );

  const resetRecordingState = useCallback(() => {
    setCurrentMeetingLink('');
    setRecordingStartTime(null);
    setCurrentMeetingId(null);
    setCurrentProject(null);
  }, []);

  const {
    hasSavedRecordingRef,
    hasDiscardedRecordingRef,
    isSaveModalOpen,
    recordingError,
    handleRecordingError,
    handleStopRecording,
    handleDiscardRecording,
    handleSaveRecording,
    handleSaveModalOpenChange,
    handleRecordingErrorConfirm,
  } = useRecordingFlowSaveHandler({
    currentMeetingId,
    currentMeetingLink,
    currentProject,
    recordingStartTime,
    meetingIdRef,
    deleteMeetingAsync,
    setIsRecording,
    resetRecordingState,
    navigateToCreateMeeting,
  });

  const openStartRecordingModal = useCallback(() => {
    setIsRecordingModalOpen(true);
  }, []);

  const handleStartRecordingWithLink = useRecordingFlowStartHandler({
    createMeetingAsync,
    updateMeetingAsync,
    buildDraftPayload: buildRecordingDraftPayload,
    resolveProject: resolveRecordingProject,
    startScreenCapture,
    projectOptions,
    translate: (key) => t(key),
    hasSavedRecordingRef,
    hasDiscardedRecordingRef,
    meetingIdRef,
    setCurrentMeetingLink,
    setRecordingStartTime,
    setIsRecordingModalOpen,
    setIsRecording,
    setCurrentMeetingId,
    setCurrentProject,
    setSelectedProjectForRecording,
    resetRecordingState,
    onRecordingError: handleRecordingError,
  });

  const screenRecorder = useMemo(
    () =>
      buildScreenRecorderModel({
        isRecordingModalOpen,
        isRecording,
        meetingId: currentMeetingId,
        onStop: handleStopRecording,
        onError: handleRecordingError,
        onReady: setStartScreenCapture,
        enableMicrophone,
      }),
    [currentMeetingId, handleRecordingError, handleStopRecording, isRecording, isRecordingModalOpen],
  );

  const startRecordingModalProps = useMemo(
    () =>
      buildStartRecordingModalProps({
        isOpen: isRecordingModalOpen,
        setIsOpen: setIsRecordingModalOpen,
        onStartRecording: handleStartRecordingWithLink,
        projectOptions,
        projectsLoading,
        defaultProjectId: selectedProjectForRecording,
      }),
    [handleStartRecordingWithLink, isRecordingModalOpen, projectOptions, projectsLoading, selectedProjectForRecording],
  );

  const saveRecordingModalProps = useMemo(
    () =>
      buildSaveRecordingModalProps({
        isOpen: isSaveModalOpen,
        onOpenChange: (open) => {
          void handleSaveModalOpenChange(open);
        },
        onSave: handleSaveRecording,
        onDiscard: () => {
          void handleDiscardRecording();
        },
      }),
    [handleDiscardRecording, handleSaveModalOpenChange, handleSaveRecording, isSaveModalOpen],
  );

  const errorDialogProps = useMemo(
    () =>
      buildRecordingErrorDialogProps({
        error: recordingError,
        onConfirm: () => {
          void handleRecordingErrorConfirm();
        },
        confirmLabel: t('recording.errors.ok'),
      }),
    [handleRecordingErrorConfirm, recordingError, t],
  );

  return {
    startRecordingModalProps,
    saveRecordingModalProps,
    screenRecorder,
    openStartRecordingModal,
    setSelectedProjectForRecording,
    selectedProjectForRecording,
    errorDialogProps,
  };
};
