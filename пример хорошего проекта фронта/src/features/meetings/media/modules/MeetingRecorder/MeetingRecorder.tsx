import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui';
import { ScreenRecorder } from '../ScreenRecorder/ScreenRecorder';
import { StartRecordingModal } from '../StartRecordingModal/StartRecordingModal';
import {
  type MeetingRecorderProps,
  type RecordingProjectSelection,
} from '../StartRecordingModal/StartRecordingModal';

/**
 * Управляет запуском и остановкой записи встречи через модальное окно и preview recorder.
 * @returns JSX кнопки запуска, модального окна и активного recorder preview.
 */
export const MeetingRecorder = ({
  showTriggerButton = true,
  onRecordingStart,
  onRecordingStop,
  onError,
  projects = [],
  isProjectsLoading = false,
  defaultProjectId = null,
  onCreateProject,
}: MeetingRecorderProps) => {
  const { t } = useTranslation('meetings');
  // Хранит открытость стартового модального окна записи.
  const [isModalOpen, setIsModalOpen] = useState(false);
  // Хранит флаг активной записи для переключения на preview recorder.
  const [isRecording, setIsRecording] = useState(false);

  // Запоминает контекст записи и переводит компонент в режим записи.
  const handleStartRecording = (link: string, project: RecordingProjectSelection) => {
    setIsRecording(true);
    setIsModalOpen(false);
    onRecordingStart?.(link, project);
  };

  // Останавливает активную запись и очищает локальный контекст встречи.
  const handleStopRecording = () => {
    setIsRecording(false);
    onRecordingStop?.();
  };

  return (
    <>
      {showTriggerButton && !isRecording && (
        <Button onClick={() => setIsModalOpen(true)} variant="primary" size="lg">
          {t('recording.recorder.start')}
        </Button>
      )}

      <StartRecordingModal
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        onStartRecording={handleStartRecording}
        projects={projects}
        isProjectsLoading={isProjectsLoading}
        defaultProjectId={defaultProjectId}
        onCreateProject={onCreateProject}
      />

      {isRecording && (
        <ScreenRecorder isRecording={isRecording} onStop={handleStopRecording} onError={onError} />
      )}
    </>
  );
};
