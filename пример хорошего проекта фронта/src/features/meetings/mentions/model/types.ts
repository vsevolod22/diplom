export interface MeetingMentionCandidate {
  id: string;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
}

export type MeetingMentionDirectory = Map<string, MeetingMentionCandidate>;

export interface MeetingMentionContext {
  candidates: MeetingMentionCandidate[];
  directory: MeetingMentionDirectory;
}

export interface MeetingMentionMatch {
  start: number;
  end: number;
  query: string;
}

export interface MeetingMentionTextFragment {
  key: string;
  type: 'text' | 'mention';
  value: string;
  candidate?: MeetingMentionCandidate;
}
