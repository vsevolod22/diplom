import { useCallback } from 'react';
import { toast } from 'sonner';

import type { CreateMeetingFormValues, MeetingFormController } from '@/features/meetings/form';
import i18n from '@/shared/config/i18n/i18n';

import { detectMediaAttributes, type UploadMediaFormat } from '@/features/meetings/media';

interface UploadMeetingSubmitOptions {
  /** `handleSubmit` из RHF-формы. */
  handleSubmit: MeetingFormController['handleSubmit'];
  /** Выбранный файл, который должен быть загружен вместе с встречей. */
  meetingUploadFile: File | null;
  /** Текущий пользователь, от имени которого выполняется загрузка. */
  userId: string | null | undefined;
  /** Обертка над полным upload-потоком (save + upload). */
  submitMeeting: (
    /** Текущие значения RHF-формы встречи. */
    formData: CreateMeetingFormValues,
    /** Параметры шага загрузки файла. */
    options: {
      /** Файл для загрузки. */
      file: File;
      /** Временный идентификатор файла для upload API. */
      fileId: string;
      /** Идентификатор пользователя-владельца файла. */
      forUserId: string;
      /** Явно определенный формат медиафайла. */
      mediaFormat?: UploadMediaFormat;
      /** Нужно ли запускать расшифровку сразу после загрузки. */
      doTranscribe?: boolean;
    },
  ) => Promise<unknown>;
}

/**
 * Возвращает обработчик основной кнопки upload-сценария.
 * Внутри выполняет валидацию обязательных условий и запуск submit-потока.
 */
export const useUploadMeetingSubmit = ({
  handleSubmit,
  meetingUploadFile,
  userId,
  submitMeeting,
}: UploadMeetingSubmitOptions) =>
  useCallback(() => {
    if (!meetingUploadFile) {
      toast.error(i18n.t('view.upload.toast.attach_file_required', { ns: 'meetings' }));
      return;
    }
    if (!userId) {
      toast.error(i18n.t('view.upload.toast.user_missing', { ns: 'meetings' }));
      return;
    }

    const { mediaFormat } = detectMediaAttributes(meetingUploadFile);
    // Генерируем клиентский id файла, который требуется upload API.
    const fileId = typeof crypto?.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}`;

    void handleSubmit(async (formData: CreateMeetingFormValues) => {
      try {
        await submitMeeting(formData, {
          file: meetingUploadFile,
          fileId,
          forUserId: userId,
          mediaFormat,
          doTranscribe: false,
        });
        toast.success(i18n.t('view.upload.toast.success', { ns: 'meetings' }));
      } catch {
        toast.error(i18n.t('view.upload.toast.fail', { ns: 'meetings' }));
      }
    })();
  }, [handleSubmit, meetingUploadFile, submitMeeting, userId]);
