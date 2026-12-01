import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { useCallback } from 'react';

import type { MeetingDTO } from '@/shared/api/kubb/types';
import type {
  RecordingDraftPayload,
  RecordingProject,
  RecordingProjectOption,
} from './model/recording-flow';

interface UseRecordingFlowStartHandlerOptions {
  createMeetingAsync: (payload: RecordingDraftPayload) => Promise<unknown>;
  updateMeetingAsync: (
    meetingId: string,
    payload: Pick<
      RecordingDraftPayload,
      'title' | 'url' | 'start_datetime' | 'project_title' | 'status' | 'tags' | 'project_id'
    >,
  ) => Promise<unknown>;
  buildDraftPayload: (options: {
    meetingLink: string;
    startTime: Date;
    project: RecordingProject;
    translate: (key: string) => string;
  }) => RecordingDraftPayload;
  resolveProject: (project: RecordingProject, projectOptions: RecordingProjectOption[]) => RecordingProject;
  startScreenCapture: ((options?: { meetingId?: string }) => Promise<void>) | null;
  projectOptions: RecordingProjectOption[];
  translate: (key: string) => string;
  hasSavedRecordingRef: MutableRefObject<boolean>;
  hasDiscardedRecordingRef: MutableRefObject<boolean>;
  meetingIdRef: MutableRefObject<string | null>;
  setCurrentMeetingLink: Dispatch<SetStateAction<string>>;
  setRecordingStartTime: Dispatch<SetStateAction<Date | null>>;
  setIsRecordingModalOpen: Dispatch<SetStateAction<boolean>>;
  setIsRecording: Dispatch<SetStateAction<boolean>>;
  setCurrentMeetingId: Dispatch<SetStateAction<string | null>>;
  setCurrentProject: Dispatch<SetStateAction<RecordingProject | null>>;
  setSelectedProjectForRecording: Dispatch<SetStateAction<string | null>>;
  resetRecordingState: () => void;
  onRecordingError: (error: string) => void;
}

export const useRecordingFlowStartHandler = ({
  createMeetingAsync,
  updateMeetingAsync,
  buildDraftPayload,
  resolveProject,
  startScreenCapture,
  projectOptions,
  translate,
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
  onRecordingError,
}: UseRecordingFlowStartHandlerOptions) =>
  useCallback(
    async (meetingLink: string, project: RecordingProject) => {
      hasSavedRecordingRef.current = false;
      hasDiscardedRecordingRef.current = false;

      if (!startScreenCapture) {
        onRecordingError(translate('recording.errors.prepare_failed'));
        return;
      }

      const startTime = new Date();
      const resolvedProject = resolveProject(project, projectOptions);

      setCurrentMeetingLink(meetingLink);
      setRecordingStartTime(startTime);
      setIsRecordingModalOpen(false);
      setIsRecording(true);
      setCurrentMeetingId(null);
      setCurrentProject(resolvedProject);
      setSelectedProjectForRecording(project.id ?? null);

      let draftMeetingId: string | null = null;

      try {
        const draftPayload = buildDraftPayload({
          meetingLink,
          startTime,
          project: resolvedProject,
          translate,
        });

        const draftMeeting = (await createMeetingAsync(draftPayload)) as MeetingDTO | undefined;

        draftMeetingId = draftMeeting?.id ?? null;

        if (!draftMeetingId) {
          throw new Error(translate('recording.errors.missing_id'));
        }

        await updateMeetingAsync(draftMeetingId, {
          title: draftPayload.title,
          url: draftPayload.url,
          start_datetime: draftPayload.start_datetime,
          project_title: draftPayload.project_title,
          status: draftPayload.status,
          tags: draftPayload.tags,
          project_id: draftPayload.project_id,
        });

        setCurrentMeetingId(draftMeetingId);
        meetingIdRef.current = draftMeetingId;

        await startScreenCapture({ meetingId: draftMeetingId });
      } catch (error) {
        console.error('Error starting capture:', error);
        setIsRecording(false);
        meetingIdRef.current = draftMeetingId ?? null;
        resetRecordingState();
        onRecordingError(translate('recording.errors.start_failed'));
      }
    },
    [
      createMeetingAsync,
      buildDraftPayload,
      hasDiscardedRecordingRef,
      hasSavedRecordingRef,
      meetingIdRef,
      onRecordingError,
      projectOptions,
      resetRecordingState,
      resolveProject,
      setCurrentMeetingId,
      setCurrentMeetingLink,
      setCurrentProject,
      setIsRecording,
      setIsRecordingModalOpen,
      setRecordingStartTime,
      setSelectedProjectForRecording,
      startScreenCapture,
      translate,
      updateMeetingAsync,
    ],
  );
