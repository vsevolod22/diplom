// Единая точка экспорта form-boundary встречи: RHF, submit helpers и UI-секции.
export {
  createMeetingDefaultValues,
  meetingFormSchema,
  type CreateMeetingFormValues,
  type MeetingFormController,
  type MeetingFormValues,
  type UseMeetingFormOptions,
  useMeetingForm,
} from './model/form/create-meeting-form.control';
export {
  buildMeetingBasePayload,
  buildMeetingMutationPayload,
  collectMeetingMemberIds,
  parseCreateMeetingPayload,
  parseMeetingBaseUpdatePayload,
  parseUpdateMeetingPayload,
  type MeetingFormParticipant,
} from './model/utils/submit';
export {
  applyMeetingLocationPrefill,
  mapMeetingToMeetingFormValues,
  type MeetingLocationPrefillState,
} from './model/utils/mappers';
export { MeetingBasicInfo } from './ui/MeetingForm/MeetingBasicInfo';
export type { MeetingProjectOption } from './model/types/meeting-project-option';
export { MeetingFormActions } from './ui/MeetingForm/MeetingFormActions';
export { MeetingFormPage } from './ui/MeetingFormPage/MeetingFormPage';
export { MeetingFormPageBody } from './ui/MeetingFormPage/MeetingFormPageBody';
export { MeetingFormPageSkeleton } from './ui/MeetingFormPage/MeetingFormPageSkeleton';
export { MeetingFormSubmitError } from './ui/MeetingFormPage/MeetingFormSubmitError';
export { useMeetingCreateProjectDialog } from './model/hooks/use-meeting-create-project-dialog';
export type { UseMeetingCreateProjectDialogResult } from './model/hooks/use-meeting-create-project-dialog';
export { useMeetingProjectField } from './model/hooks/use-meeting-project-field';
export type { UseMeetingProjectFieldResult } from './model/hooks/use-meeting-project-field';
export {
  useSubmitMeetingMutation,
  type SubmitMeetingOptions,
} from './model/hooks/use-submit-meeting-mutation';
