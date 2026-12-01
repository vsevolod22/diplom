import type {
  RecordingProjectSelection,
  StartRecordingProjectOption,
} from '../types/start-recording-modal';

type ResolveSelectedProjectIdParams = {
  defaultProjectId?: string | null;
  projects: StartRecordingProjectOption[];
};

export const resolveSelectedProjectId = ({
  defaultProjectId,
  projects,
}: ResolveSelectedProjectIdParams): string | null => {
  if (defaultProjectId && projects.some((project) => project.id === defaultProjectId)) {
    return defaultProjectId;
  }

  return null;
};

type CanStartRecordingParams = {
  meetingLink: string;
  isCreatingMeeting: boolean;
  selectedProjectId: string | null;
};

export const canStartRecording = ({
  meetingLink,
  isCreatingMeeting,
  selectedProjectId,
}: CanStartRecordingParams) =>
  Boolean(meetingLink.trim()) && !isCreatingMeeting && Boolean(selectedProjectId);

export const buildRecordingProjectSelection = (
  projects: StartRecordingProjectOption[],
  selectedProjectId: string | null,
): RecordingProjectSelection => {
  const selectedProject = selectedProjectId
    ? projects.find((project) => project.id === selectedProjectId)
    : undefined;

  return {
    id: selectedProject?.id ?? null,
    title: selectedProject?.title ?? null,
  };
};
