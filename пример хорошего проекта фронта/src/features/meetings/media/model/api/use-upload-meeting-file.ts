import { useMutation } from '@tanstack/react-query';

import type { FileUploadRouterFinishFileApiV1MeetingMeetingIdFileUploadFinishMutationResponse } from '@/shared/api/kubb';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import i18n from '@/shared/config/i18n/i18n';

import type { UploadMediaFormat } from '../utils';
import {
  finishUploadMeetingFile,
  requestUploadMeetingPresignedUrl,
  uploadMeetingFileToStorage,
} from '../modules/upload-meeting-file-pipeline';

const getUploadMeetingFileErrorMessage = (error: unknown): string | undefined => {
  const parsedError = parseApiError(error);

  return (
    formatApiErrorMessage(parsedError.detail) ??
    parsedError.message ??
    i18n.t('upload.errors.generic', {
      ns: 'meetings',
      defaultValue: 'Не удалось загрузить файл встречи.',
    })
  );
};

export interface UploadMeetingFileOptions {
  meetingId: string;
  file: File;
  fileId: string;
  forUserId: string;
  doTranscribe?: boolean;
  mediaFormat?: UploadMediaFormat;
}

export type UploadMeetingFileResult = {
  uploadUrl: string;
  presignedFields?: Record<string, string>;
  finishResponse: FileUploadRouterFinishFileApiV1MeetingMeetingIdFileUploadFinishMutationResponse;
};

export const useUploadMeetingFile = () => {
  const mutation = useMutation<UploadMeetingFileResult, unknown, UploadMeetingFileOptions>({
    mutationFn: async (options) => {
      const uploadRequest = await requestUploadMeetingPresignedUrl(options);
      await uploadMeetingFileToStorage(uploadRequest, options.file);
      const finishResponse = await finishUploadMeetingFile(options);

      return {
        uploadUrl: uploadRequest.uploadUrl,
        presignedFields: uploadRequest.fields,
        finishResponse,
      };
    },
  });

  const uploadMeetingFileAsync = (options: UploadMeetingFileOptions) => mutation.mutateAsync(options);

  const errorMessage = mutation.isError ? getUploadMeetingFileErrorMessage(mutation.error) : undefined;

  return {
    uploadMeetingFileAsync,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    errorMessage,
    data: mutation.data,
  };
};
