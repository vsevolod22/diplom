export interface AdminParticipant {
  access?: string | null;
  avatar: string | null;
  email: string | null;
  id: string;
  isCreator?: boolean;
  isInvited?: boolean;
  name: string | null;
  position: string | null;
  role: string | null;
  roleKey?: string | null;
}

export interface AdminParticipantSuggestion {
  avatar: string | null;
  email: string | null;
  id: string;
  name: string | null;
}
