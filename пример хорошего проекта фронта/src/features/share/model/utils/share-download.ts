import { API_CONFIG } from '@/shared/api/config';
import { meetingShareDownloadMeetingFileApiV1MeetingMeetingIdShareDownloadQueryParamsSchema } from '@/shared/api/kubb';
import { getAuthMiddlewareAccessToken } from '@/shared/api/request-client';

import type { DownloadMeetingShareRequest } from '../types/types';
import { resolveShareFileFormat, resolveShareFileName } from './share-file-mapping';

// Служебные метаданные для выполнения запроса скачивания.
interface ShareDownloadRequestMeta {
  url: string;
  fallbackName: string;
  headers: HeadersInit;
}

// Вычисляет базовый URL запроса с учетом mixed-content в https-окружении.
const resolveBaseUrl = (): string | undefined => {
  const windowOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;
  const apiBaseUrl = API_CONFIG.API_BASE_URL;

  if (apiBaseUrl && windowOrigin?.startsWith('https://') && apiBaseUrl.startsWith('http:')) {
    return windowOrigin;
  }

  return apiBaseUrl ?? windowOrigin;
};

/**
 * Готовит URL, заголовки и fallback-имя файла для скачивания.
 * @param options Параметры скачивания из submit-плана.
 */
export const createShareDownloadRequestMeta = (
  options: DownloadMeetingShareRequest,
): ShareDownloadRequestMeta => {
  const { meetingId, fileType, format, meetingTitle } = options;

  if (!meetingId) {
    throw new Error('meetingId is required');
  }

  const params = meetingShareDownloadMeetingFileApiV1MeetingMeetingIdShareDownloadQueryParamsSchema.parse({
    file_name: resolveShareFileName(fileType),
    file_format: resolveShareFileFormat(format),
  });

  const fallbackName = `${meetingTitle ?? 'meeting'}-${fileType}.${params.file_format}`;
  const relativePath = `/api/v1/meeting/${meetingId}/share/download/`;
  const searchParams = new URLSearchParams(params);
  const baseUrl = resolveBaseUrl();

  const url = (() => {
    if (!baseUrl) {
      return `${relativePath}?${searchParams.toString()}`;
    }

    // Пробуем собрать абсолютный URL. При ошибке fallback на относительный путь.
    try {
      const absoluteUrl = new URL(relativePath, baseUrl);
      absoluteUrl.search = searchParams.toString();
      return absoluteUrl.toString();
    } catch {
      return `${relativePath}?${searchParams.toString()}`;
    }
  })();

  const accessToken = getAuthMiddlewareAccessToken();

  return {
    url,
    fallbackName,
    headers: {
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      Accept: 'application/octet-stream',
    },
  };
};

/**
 * Извлекает имя файла из `Content-Disposition`, если сервер его передал.
 * @param response HTTP-ответ скачивания.
 * @param fallback Имя по умолчанию, если заголовок отсутствует.
 */
export const resolveDownloadFilename = (response: Response, fallback: string): string => {
  const contentDisposition = response.headers.get('Content-Disposition') ?? '';
  const match =
    contentDisposition.match(/filename\\*=UTF-8''([^;]+)/) ??
    contentDisposition.match(/filename="?([^"]+)"?/);

  if (!match?.[1]) {
    return fallback;
  }

  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
};

// Запускает скачивание Blob в браузере и освобождает временный URL.
export const triggerBlobDownload = (blob: Blob, filename: string): void => {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(blobUrl);
};
