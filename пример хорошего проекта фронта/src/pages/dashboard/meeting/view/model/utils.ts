import { Participant, ParticipantSuggestion } from '@/features/participants';
import { formatParticipantsText } from '@/shared/utils';
import i18n from '@/shared/config/i18n/i18n';

type MeetingParticipantRoleOption = {
  value: string;
  label: string;
};

export const ROLE_OPTIONS: MeetingParticipantRoleOption[] = [
  { value: 'moderator', label: i18n.t('meetings:view.participant_roles.moderator') },
  { value: 'speaker', label: i18n.t('meetings:view.participant_roles.speaker') },
  { value: 'viewer', label: i18n.t('meetings:view.participant_roles.viewer') },
];

const DEFAULT_ROLE = ROLE_OPTIONS[0]?.value ?? i18n.t('meetings:view.participant_roles.not_specified');

export const mapSuggestionToParticipant = (candidate: ParticipantSuggestion): Participant => ({
  id: candidate.id,
  name: candidate.name,
  email: candidate.email,
  avatar: candidate.avatar,
  position: null,
  role: DEFAULT_ROLE,
  access: null,
});

export { formatParticipantsText };
