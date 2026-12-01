import {
  fileUploadRouterFinishFileApiV1MeetingMeetingIdFileUploadFinish,
  fileUploadRouterPostFileApiV1MeetingMeetingIdFileUpload,
  type FileUploadRouterFinishFileApiV1MeetingMeetingIdFileUploadFinishMutationResponse,
  type FileUploadRouterPostFileApiV1MeetingMeetingIdFileUploadQueryParams,
  type FileUploadRouterPostFileApiV1MeetingMeetingIdFileUploadQueryResponse,
} from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import i18n from '@/shared/config/i18n/i18n';
import { z } from 'zod/v4';
import type { UploadMediaFormat } from '../utils';

export type UploadMeetingPipelineRequest = {
  meetingId: string;
  fileId: string;
  mediaFormat?: UploadMediaFormat;
};

export type UploadMeetingPipelineFinishRequest = Pick<UploadMeetingPipelineRequest, 'meetingId' | 'fileId'>;

export type NormalizedUploadRequest = {
  uploadUrl: string;
  fields?: Record<string, string>;
};

const UploadMeetingPresignedUrlResponseSchema = z.union([
  z.string(),
  z.object({
    url: z.string().optional(),
    uri: z.string().optional(),
    fields: z.record(z.string(), z.string()).optional(),
  }),
]);

type OptionalUploadMeetingPresignedUrlParams = Omit<
  FileUploadRouterPostFileApiV1MeetingMeetingIdFileUploadQueryParams,
  'media_format'
> & {
  media_format?: FileUploadRouterPostFileApiV1MeetingMeetingIdFileUploadQueryParams['media_format'];
};

const translateUploadMeetingError = (key: string, fallback: string): string =>
  i18n.t(key, {
    ns: 'meetings',
    defaultValue: fallback,
  });

export const requestUploadMeetingPresignedUrl = async ({
  meetingId,
  fileId,
  mediaFormat,
}: UploadMeetingPipelineRequest): Promise<NormalizedUploadRequest> => {
  let data: FileUploadRouterPostFileApiV1MeetingMeetingIdFileUploadQueryResponse;
  const params: OptionalUploadMeetingPresignedUrlParams = {
    file_id: fileId,
    ...(mediaFormat ? { media_format: mediaFormat } : {}),
  };

  try {
    const response = await fileUploadRouterPostFileApiV1MeetingMeetingIdFileUpload(
      {
        meeting_id: meetingId,
        params: params as FileUploadRouterPostFileApiV1MeetingMeetingIdFileUploadQueryParams,
      },
      kubbAuthClientConfig,
    );
    data = response.data;
  } catch {
    throw new Error(
      translateUploadMeetingError(
        'upload.errors.presigned',
        'Не удалось получить ссылку для загрузки файла.',
      ),
    );
  }

  const parsedResponse = UploadMeetingPresignedUrlResponseSchema.safeParse(data);

  if (!parsedResponse.success) {
    throw new Error(
      translateUploadMeetingError(
        'upload.errors.missing_url',
        'Сервис загрузки не вернул адрес для отправки файла.',
      ),
    );
  }

  const normalizedResponse = parsedResponse.data;
  const uploadUrl =
    typeof normalizedResponse === 'string'
      ? normalizedResponse
      : (normalizedResponse.url ?? normalizedResponse.uri);
  const fields = typeof normalizedResponse === 'string' ? undefined : normalizedResponse.fields;

  if (!uploadUrl) {
    throw new Error(
      translateUploadMeetingError(
        'upload.errors.missing_url',
        'Сервис загрузки не вернул адрес для отправки файла.',
      ),
    );
  }

  return { uploadUrl, fields };
};

export const uploadMeetingFileToStorage = async (uploadRequest: NormalizedUploadRequest, file: File) => {
  const hasFormFields = uploadRequest.fields && Object.keys(uploadRequest.fields).length > 0;

  const response = hasFormFields
    ? await (() => {
        const formData = new FormData();
        Object.entries(uploadRequest.fields ?? {}).forEach(([key, value]) => {
          formData.append(key, value);
        });
        formData.append('file', file);
        return fetch(uploadRequest.uploadUrl, {
          method: 'POST',
          body: formData,
        });
      })()
    : await (() => {
        // Keep signed upload behavior stable for presigned PUT URLs.
        const contentType = 'application/octet-stream';
        return fetch(uploadRequest.uploadUrl, {
          method: 'PUT',
          body: file,
          headers: {
            'Content-Type': contentType,
          },
        });
      })();

  if (!response.ok) {
    throw new Error(
      translateUploadMeetingError('upload.errors.storage', 'Не удалось загрузить файл в хранилище.'),
    );
  }
};

export const finishUploadMeetingFile = async ({
  meetingId,
  fileId,
}: UploadMeetingPipelineFinishRequest): Promise<FileUploadRouterFinishFileApiV1MeetingMeetingIdFileUploadFinishMutationResponse> => {
  try {
    const response = await fileUploadRouterFinishFileApiV1MeetingMeetingIdFileUploadFinish(
      {
        meeting_id: meetingId,
      },
      {
        ...kubbAuthClientConfig,
        params: {
          file_id: fileId,
        },
      },
    );

    return response.data;
  } catch {
    throw new Error(
      translateUploadMeetingError('upload.errors.finish', 'Не удалось завершить загрузку файла встречи.'),
    );
  }
};
