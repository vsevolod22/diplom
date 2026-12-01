import type {
  ChunkDTO,
  SpeakDTO,
  SummaryFromFrontDTO,
  SummaryToFrontDTO,
  ToDoWithUsersDataDTO,
  ToDoWithUsersIdsDTO,
  UserBaseDTO,
} from '@/shared/api/kubb/types';

export type MeetingSummaryTodoAssignee = UserBaseDTO;

export type MeetingSummaryTodo = ToDoWithUsersDataDTO & {
  assignee_ids?: string[] | null;
};

export type MeetingTranscriptText = SpeakDTO;

export type MeetingTranscriptChunk = Omit<ChunkDTO, 'texts'> & {
  texts: MeetingTranscriptText[];
  start_time_ms?: number | null;
  duration_ms?: number | null;
};

export interface MeetingTranscriptRow {
  id: string;
  chunkNumber: number;
  speaker: string;
  start: number;
  end: number;
  text: string;
}

export interface MeetingSummaryProgressStage {
  stage?: string | null;
  progress?: number | null;
  state?: string | null;
}

export interface MeetingSummaryResponse extends Omit<SummaryToFrontDTO, 'to_do' | 'transcribe'> {
  to_do?: MeetingSummaryTodo[] | null;
  transcribe?: MeetingTranscriptChunk[] | null;
  transcribe_status?: string | null;
  transcription_status?: string | null;
  progress_stage?: string | null;
  progress_stages?: MeetingSummaryProgressStage[] | null;
  http_status?: number | null;
}

export type MeetingSummaryTodoPayload = ToDoWithUsersIdsDTO;

export interface MeetingSummaryPayload extends Omit<SummaryFromFrontDTO, 'to_do' | 'transcribe'> {
  contain: string | null;
  summary: string | null;
  to_do: MeetingSummaryTodoPayload[];
  transcribe: MeetingTranscriptChunk[] | null;
}
