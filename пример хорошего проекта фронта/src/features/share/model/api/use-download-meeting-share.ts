import { useCallback, useState } from 'react';

import type { DownloadMeetingShareRequest } from '../types/types';
import {
  createShareDownloadRequestMeta,
  resolveDownloadFilename,
  triggerBlobDownload,
} from '../utils/share-download';

/**
 * Возвращает submit-действие скачивания файлов встречи.
 * Хук отвечает за сетевой вызов и флаг выполнения.
 */
export const useDownloadMeetingShare = () => {
  const [isPending, setIsPending] = useState(false);

  // Выполняет запрос скачивания и сохраняет файл в браузере.
  const downloadMeetingShare = useCallback(async (options: DownloadMeetingShareRequest): Promise<void> => {
    const requestMeta = createShareDownloadRequestMeta(options);
    setIsPending(true);

    try {
      const response = await fetch(requestMeta.url, {
        headers: requestMeta.headers,
      });

      if (!response.ok) {
        const message = await response.text().catch(() => '');
        throw new Error(message || 'Failed to download meeting file');
      }

      const blob = await response.blob();
      const filename = resolveDownloadFilename(response, requestMeta.fallbackName);
      triggerBlobDownload(blob, filename);
    } finally {
      setIsPending(false);
    }
  }, []);

  return {
    downloadMeetingShare,
    isPending,
  };
};
