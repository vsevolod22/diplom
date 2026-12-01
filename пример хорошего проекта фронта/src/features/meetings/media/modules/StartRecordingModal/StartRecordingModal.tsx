import { useCallback, useEffect, useState } from 'react';
import { Plus, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import {
  buildRecordingProjectSelection,
  canStartRecording,
  resolveSelectedProjectId,
} from '../../model/modules/start-recording-modal-state';
import type {
  RecordingProjectSelection,
  StartRecordingProjectOption,
} from '../../model/types/start-recording-modal';

export type { RecordingProjectSelection, StartRecordingProjectOption } from '../../model/types/start-recording-modal';

export interface StartRecordingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStartRecording: (meetingLink: string, project: RecordingProjectSelection) => void | Promise<void>;
  projects: StartRecordingProjectOption[];
  isProjectsLoading?: boolean;
  defaultProjectId?: string | null;
  onCreateProject?: () => void;
}

export type ScreenRecorderStartOptions = {
  meetingId?: string;
};

export type ScreenRecorderStartFn = (options?: ScreenRecorderStartOptions) => Promise<void>;

export interface ScreenRecorderProps {
  isRecording: boolean;
  onStop: () => void;
  onError?: (error: string) => void;
  onReady?: (startFn: ScreenRecorderStartFn) => void;
  meetingId?: string;
  enableMicrophone?: boolean;
}

export interface MeetingRecorderProps {
  showTriggerButton?: boolean;
  onRecordingStart?: (meetingLink: string, project: RecordingProjectSelection) => void;
  onRecordingStop?: () => void;
  onError?: (error: string) => void;
  projects?: StartRecordingProjectOption[];
  isProjectsLoading?: boolean;
  defaultProjectId?: string | null;
  onCreateProject?: () => void;
}

const EMPTY_PROJECT_VALUE = '__none__';
const CREATE_PROJECT_VALUE = '__create__';

/**
 * Запрашивает ссылку встречи и проект перед запуском записи экрана.
 * Принимает состояние открытия, список проектов и колбэки модального сценария, возвращает JSX стартового модального окна.
 */
export const StartRecordingModal = ({
  open,
  onOpenChange,
  onStartRecording,
  projects,
  isProjectsLoading = false,
  defaultProjectId = null,
  onCreateProject,
}: StartRecordingModalProps) => {
  const { t } = useTranslation('meetings');
  // Хранит введенную ссылку встречи для запуска записи.
  const [meetingLink, setMeetingLink] = useState('');
  // Хранит выбранный проект или отсутствие выбора.
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    resolveSelectedProjectId({ defaultProjectId, projects }),
  );
  // Хранит флаг локального запуска, чтобы не запускать сценарий повторно.
  const [isCreatingMeeting, setIsCreatingMeeting] = useState(false);

  // Подтягивает проект по умолчанию при изменении входных данных.
  useEffect(() => {
    setSelectedProjectId(resolveSelectedProjectId({ defaultProjectId, projects }));
  }, [defaultProjectId, projects]);

  // Сбрасывает локальные поля при закрытии модального окна.
  useEffect(() => {
    if (!open) {
      setMeetingLink('');
      setSelectedProjectId(resolveSelectedProjectId({ defaultProjectId, projects }));
    }
  }, [open, defaultProjectId, projects]);

  // Проверяет заполненность формы и запускает внешний сценарий старта записи.
  const handleStart = useCallback(async () => {
    if (!canStartRecording({ meetingLink, isCreatingMeeting, selectedProjectId })) {
      return;
    }
    const link = meetingLink.trim();
    const projectSelection = buildRecordingProjectSelection(projects, selectedProjectId);

    setIsCreatingMeeting(true);
    try {
      await Promise.resolve(onStartRecording(link, projectSelection));
      setMeetingLink('');
    } finally {
      setIsCreatingMeeting(false);
    }
  }, [isCreatingMeeting, meetingLink, onStartRecording, projects, selectedProjectId]);

  // Закрывает модальное окно и сбрасывает локальные поля к начальному состоянию.
  const handleClose = () => {
    setMeetingLink('');
    setSelectedProjectId(resolveSelectedProjectId({ defaultProjectId, projects }));
    onOpenChange(false);
  };

  const isStartDisabled = !canStartRecording({ meetingLink, isCreatingMeeting, selectedProjectId });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[92vw] max-w-[652px]  rounded-3xl bg-fill-primary px-6 py-9 outline outline-1 outline-fill-quaternary outline-offset-[-1px] sm:px-10 sm:py-11"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">{t('recording.start_modal.title')}</DialogTitle>
        <DialogDescription className="sr-only">{t('recording.start_modal.description')}</DialogDescription>

        <button
          onClick={handleClose}
          className="absolute top-6 right-6 inline-flex size-6 items-center justify-center text-text-quaternary transition-colors hover:text-text-tertiary"
        >
          <XIcon className="size-3.5" />
          <span className="sr-only">{t('recording.start_modal.close')}</span>
        </button>

        <div className="flex flex-col items-center gap-6 pt-2.5">
          <h2
            className="text-center font-inter text-3xl font-semibold leading-8 text-text-quaternary"
            aria-hidden="true"
          >
            {t('recording.start_modal.heading')}
          </h2>

          <div className="flex w-full flex-col gap-5">
            <label className="font-inter text-sm font-medium leading-5 text-text-quaternary">
              {t('recording.start_modal.link_label')}
            </label>

            <div className="flex w-full flex-col gap-3">
              <Input
                type="text"
                value={meetingLink}
                onChange={(e) => setMeetingLink(e.target.value)}
                placeholder={t('recording.start_modal.link_placeholder')}
                className="flex-1"
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    canStartRecording({ meetingLink, isCreatingMeeting, selectedProjectId })
                  )
                    void handleStart();
                }}
              />

              <div className="flex flex-col gap-2">
                <label className="font-inter text-sm font-medium leading-5 text-text-quaternary">
                  {t('recording.start_modal.project_label')}
                </label>
                <Select
                  value={selectedProjectId ?? EMPTY_PROJECT_VALUE}
                  onValueChange={(value) => {
                    if (value === EMPTY_PROJECT_VALUE) {
                      setSelectedProjectId(null);
                      return;
                    }

                    if (value === CREATE_PROJECT_VALUE) {
                      onCreateProject?.();
                      return;
                    }

                    setSelectedProjectId(value);
                  }}
                  disabled={isProjectsLoading}
                >
                  <SelectTrigger className="h-10 border border-fill-tertiary bg-fill-primary">
                    <SelectValue
                      placeholder={
                        isProjectsLoading
                          ? t('recording.start_modal.project_loading')
                          : projects.length > 0
                            ? t('recording.start_modal.project_placeholder')
                            : t('recording.start_modal.project_empty')
                      }
                    />
                  </SelectTrigger>
                  <SelectContent className="max-h-50 overflow-y-auto rounded-xl border border-fill-tertiary bg-fill-primary">
                    <SelectItem value={EMPTY_PROJECT_VALUE}>
                      {t('recording.start_modal.project_none_option')}
                    </SelectItem>
                    {projects.map((project) => (
                      <SelectItem key={project.id} value={project.id}>
                        {project.title ?? project.id}
                      </SelectItem>
                    ))}
                    {onCreateProject && (
                      <SelectItem
                        value={CREATE_PROJECT_VALUE}
                        className="border-t border-fill-tertiary text-primary"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Plus className="h-4 w-4" />
                          {t('recording.start_modal.create_project')}
                        </span>
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <Button
                onClick={() => void handleStart()}
                disabled={isStartDisabled}
                className="h-12 w-full rounded-lg bg-primary px-5 py-2.5 font-inter text-sm font-semibold uppercase tracking-[0.02em] text-on-primary transition-colors hover:bg-primary-hover disabled:opacity-60 sm:w-auto sm:self-end"
              >
                {isCreatingMeeting
                  ? t('recording.start_modal.start_loading')
                  : t('recording.start_modal.start')}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
