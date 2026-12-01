import {
  CreateMeetingFeature,
  CreateMeetingLocationState,
  MeetingEditorProvider,
  useMeetingForm,
} from '@/features/meetings';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

const CreateMeetingPage = () => {
  const { t } = useTranslation('meetings');

  const meetingForm = useMeetingForm();
  const location = useLocation();
  const locationState = location.state as CreateMeetingLocationState | null;
  const meetingIdFromRecorder = locationState?.meetingId ?? null;

  return (
    <MeetingEditorProvider form={meetingForm} fallbackParticipantName={t('form.participant_unknown')}>
      <CreateMeetingFeature
        form={meetingForm}
        locationState={locationState}
        meetingIdFromRecorder={meetingIdFromRecorder}
      />
    </MeetingEditorProvider>
  );
};

export default CreateMeetingPage;
