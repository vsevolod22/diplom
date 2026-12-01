import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { useCallback, useRef, useState } from 'react';
import type { RecordingProject } from './model/recording-flow';
import type { NavigateCreatePayload } from './useRecordingFlow.types';

interface UseRecordingFlowSaveHandlerOptions {
  currentMeetingId: string | null;
  currentMeetingLink: string;
  currentProject: RecordingProject | null;
  recordingStartTime: Date | null;
  meetingIdRef: MutableRefObject<string | null>;
  deleteMeetingAsync: (meetingId: string) => Promise<unknown>;
  setIsRecording: Dispatch<SetStateAction<boolean>>;
  resetRecordingState: () => void;
  navigateToCreateMeeting: (payload: NavigateCreatePayload) => void;
}

export const useRecordingFlowSaveHandler = ({
  currentMeetingId,
  currentMeetingLink,
  currentProject,
  recordingStartTime,
  meetingIdRef,
  deleteMeetingAsync,
  setIsRecording,
  resetRecordingState,
  navigateToCreateMeeting,
}: UseRecordingFlowSaveHandlerOptions) => {
  const hasSavedRecordingRef = useRef(false);
  const hasDiscardedRecordingRef = useRef(false);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [recordingError, setRecordingError] = useState<string | null>(null);

  const handleRecordingError = useCallback(
    (error: string) => {
      console.error('Recording error:', error);
      setIsRecording(false);
      setIsSaveModalOpen(false);
      setRecordingError(error);
    },
    [setIsRecording],
  );

  const handleStopRecording = useCallback(() => {
    setIsRecording(false);
    hasSavedRecordingRef.current = false;
    hasDiscardedRecordingRef.current = false;
    setIsSaveModalOpen(true);
  }, [setIsRecording]);

  const handleDiscardRecording = useCallback(async () => {
    hasDiscardedRecordingRef.current = true;
    hasSavedRecordingRef.current = false;

    const meetingId = currentMeetingId ?? meetingIdRef.current;

    if (meetingId) {
      try {
        await deleteMeetingAsync(meetingId);
      } catch (error) {
        console.error('Failed to delete meeting draft after discard', error);
      }
    }

    meetingIdRef.current = null;
    resetRecordingState();
  }, [currentMeetingId, deleteMeetingAsync, meetingIdRef, resetRecordingState]);

  const handleSaveRecording = useCallback(() => {
    hasSavedRecordingRef.current = true;

    navigateToCreateMeeting({
      startDate: recordingStartTime,
      meetingUrl: currentMeetingLink,
      meetingId: currentMeetingId,
      projectId: currentProject?.id ?? null,
      projectTitle: currentProject?.title ?? null,
    });

    meetingIdRef.current = null;
    resetRecordingState();
  }, [
    currentMeetingId,
    currentMeetingLink,
    currentProject,
    meetingIdRef,
    navigateToCreateMeeting,
    recordingStartTime,
    resetRecordingState,
  ]);

  const handleSaveModalOpenChange = useCallback(
    async (open: boolean) => {
      if (open) {
        setIsSaveModalOpen(true);
        return;
      }

      setIsSaveModalOpen(false);

      if (hasSavedRecordingRef.current) {
        hasSavedRecordingRef.current = false;
        hasDiscardedRecordingRef.current = false;
        return;
      }

      if (!hasDiscardedRecordingRef.current) {
        await handleDiscardRecording();
      }

      hasDiscardedRecordingRef.current = false;
    },
    [handleDiscardRecording],
  );

  const handleRecordingErrorConfirm = useCallback(async () => {
    setRecordingError(null);
    setIsRecording(false);
    setIsSaveModalOpen(false);
    await handleDiscardRecording();
  }, [handleDiscardRecording, setIsRecording]);

  return {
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
  };
};
