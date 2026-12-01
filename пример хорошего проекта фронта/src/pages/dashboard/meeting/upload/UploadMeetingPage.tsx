import {
  MeetingEditorProvider,
  UploadMeetingFeature,
  UploadMeetingLocationState,
  useMeetingForm,
} from '@/features/meetings';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

const UploadMeetingPage = () => {
  const { t } = useTranslation('meetings');

  const meetingForm = useMeetingForm();
  const location = useLocation();
  const locationState = location.state as UploadMeetingLocationState | null;

  return (
    <MeetingEditorProvider form={meetingForm} fallbackParticipantName={t('form.participant_unknown')}>
      <UploadMeetingFeature form={meetingForm} locationState={locationState} />
    </MeetingEditorProvider>
  );
};

export default UploadMeetingPage;
