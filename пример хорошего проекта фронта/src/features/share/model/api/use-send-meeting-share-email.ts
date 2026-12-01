import {
  shareEmailDTOSchema,
  useMeetingShareSendMeetingEmailApiV1MeetingMeetingIdShareEmail,
} from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';

import type { SendMeetingShareEmailRequest } from '../types/types';
import { resolveShareFileFormat, resolveShareFileName } from '../utils/share-file-mapping';

/**
 * Возвращает submit-действие отправки файлов встречи на email.
 * Хук владеет только transport-запросом и флагом выполнения.
 */
export const useSendMeetingShareEmail = () => {
  const mutation = useMeetingShareSendMeetingEmailApiV1MeetingMeetingIdShareEmail(kubbAuthHookClientOptions);

  // Проверяет минимальные входные условия и вызывает Kubb-мутацию.
  const sendMeetingShareEmail = async (options: SendMeetingShareEmailRequest): Promise<void> => {
    const { meetingId, fileType, format, email } = options;

    if (!meetingId) {
      throw new Error('meetingId is required');
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      throw new Error('Email is required');
    }

    const fileName = resolveShareFileName(fileType);
    const fileFormat = resolveShareFileFormat(format);

    const body = shareEmailDTOSchema.parse({
      file_name: fileName,
      file_format: fileFormat,
      emails: [trimmedEmail],
    });

    await mutation.mutateAsync({
      meeting_id: meetingId,
      data: body,
    });
  };

  return {
    sendMeetingShareEmail,
    isPending: mutation.isPending,
  };
};
