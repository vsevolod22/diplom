// MeetingEditorProvider (feat/meetings/editor)
export { useParticipantsManager } from './model/hooks/useParticipantsManager';
export {
  buildStableParticipantFallbackId,
  buildSuggestionsFromMembers,
  normalizeParticipantBoolean,
  normalizeParticipantIdentifier,
  normalizeParticipantRoleKey,
  normalizeParticipantString,
  resolveMemberId,
  sanitizeParticipantAvatar,
} from './model/utils/participants';

// use-create-meetings-page-{create,upload}-model.types (page/dashboard/meeting/*/model/hooks)
export type { UseParticipantsManagerResult } from './model/hooks/useParticipantsManager';

// ProjectInfoForm, CreateProjectDialog, ProjectAccessTab (feat/projects), ParticipantsDialog, useMeetingParticipantsAdapter (feat/meetings), mapSuggestionToParticipant (page/dashboard/meeting/view)
export type { Participant, ParticipantMember, ParticipantSuggestion } from './model/types';

// ProjectInfoForm, CreateProjectDialog (feat/projects), ParticipantsDialog (feat/meetings)
export type { ColumnKey, ParticipantsColumnsConfig } from './model/types';

// ProjectInfoForm, ProjectAccessTab (feat/projects), MeetingFormPage, ParticipantsDialog (feat/meetings)
export { ParticipantsManager, type ParticipantsManagerProps } from './modules/ParticipantsManager';
