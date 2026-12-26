import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { requestBrowserSessionCheck } from '@/shared/api/auth/readBrowserSession';
import { scanSession } from '@/shared/api/auth/scanSession';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { uploadArchive, type ArchiveInput } from './uploadArchive';

function abortActive(active: RefObject<XMLHttpRequest | null>) {
  const request = active.current;
  active.current = null;
  request?.abort();
}

export function useArchiveUpload([, generation, subject]: LiveContext['scope']) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const active = useRef<XMLHttpRequest | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sentWithoutConfirmation, setSentWithoutConfirmation] = useState(false);
  const cancelToast = useRef<string | number | undefined>(undefined);
  useErrorToast(error);

  useLayoutEffect(
    () => () => {
      abortActive(active);

      if (cancelToast.current !== undefined) {
        toast.dismiss(cancelToast.current);
      }
    },
    [generation, subject],
  );

  function currentSession() {
    const current = scanSession();

    return current.subject === subject && current.generation === generation;
  }

  function cancel() {
    abortActive(active);
    setProgress(null);

    if (progress === 100) {
      setSentWithoutConfirmation(true);
    } else {
      cancelToast.current = toast.info('Загрузка отменена.');
    }
  }

  function clearFeedback() {
    setError(null);
    setSentWithoutConfirmation(false);

    if (cancelToast.current !== undefined) {
      toast.dismiss(cancelToast.current);
      cancelToast.current = undefined;
    }
  }

  async function submit(input: ArchiveInput) {
    if (active.current || !currentSession()) {
      return;
    }

    const request = new XMLHttpRequest();
    const current = () => active.current === request && currentSession();
    active.current = request;
    clearFeedback();
    setProgress(0);

    try {
      const result = await uploadArchive(request, subject, input, (percent) => {
        if (current()) {
          setProgress(percent);
        }
      });

      if (!current()) {
        return;
      }

      if ('scanId' in result) {
        void navigate(`/scans/archive/${result.scanId}`);

        return;
      }

      setError(result.error);

      if (request.status === 401 || request.status === 403) {
        void requestBrowserSessionCheck(client);
      }
    } catch {
      if (current()) {
        setError('Не удалось отправить файлы. Повторите попытку.');
      }
    }

    if (current()) {
      active.current = null;
      setProgress(null);
    }
  }

  return { submit, progress, cancel, sentWithoutConfirmation, error, clearFeedback };
}
