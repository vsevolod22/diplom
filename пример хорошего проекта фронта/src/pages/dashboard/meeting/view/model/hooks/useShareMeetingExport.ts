import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useAuthStore } from '@/features/auth';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { API_CONFIG } from '@/shared/api/config';

export type ShareProvider = 'CONFLUENCE' | 'JIRA' | 'YANDEX_TRACKER';
export type ShareExportKind = 'summary' | 'transcribe' | 'to-do';

interface ShareCommonPayload {
  meetingId?: string | null;
  provider: ShareProvider;
  title: string;
  targetUrl: string;
}

interface ShareTodoPayload extends ShareCommonPayload {
  todoIds: string[];
}

type SharePayloadByKind = {
  summary: ShareCommonPayload;
  transcribe: ShareCommonPayload;
  'to-do': ShareTodoPayload;
};

const buildShareUrl = (kind: ShareExportKind, payload: ShareCommonPayload) => {
  if (!payload.meetingId) {
    throw new Error('meetingId is required');
  }

  const url = new URL(
    `/api/v1/meeting/${payload.meetingId}/share/${payload.provider}/${kind}/`,
    API_CONFIG.API_BASE_URL,
  );
  url.searchParams.set('title', payload.title);
  url.searchParams.set('target_url', payload.targetUrl);

  return url.toString();
};

const buildErrorMessage = async (response: Response, fallback: string) => {
  try {
    const data = await response.json();
    if (data && typeof data.detail === 'string') {
      return formatApiErrorMessage(data.detail);
    }
  } catch {
    /* noop */
  }

  try {
    const text = await response.text();
    if (text) {
      return formatApiErrorMessage(text);
    }
  } catch {
    /* noop */
  }

  return fallback;
};

/**
 * Отправляет экспорт встречи во внешние системы и хранит состояние текущего share-действия.
 * Возвращает методы экспорта, текущий pending-статус и текст ошибки.
 */
export const useShareMeetingExport = () => {
  const { t } = useTranslation('meetings');
  const token = useAuthStore((state) => state.access_token);
  // Хранит тип экспортной операции, выполняющейся прямо сейчас.
  const [pendingAction, setPendingAction] = useState<ShareExportKind | null>(null);
  // Хранит текст ошибки последнего неуспешного экспорта.
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Выполняет HTTP-запрос экспорта выбранного типа и нормализует ошибки.
  const sendShare = useCallback(
    async <K extends ShareExportKind>(kind: K, payload: SharePayloadByKind[K]) => {
      setErrorMessage(null);
      const url = buildShareUrl(kind, payload);

      setPendingAction(kind);
      try {
        const body = kind === 'to-do' ? JSON.stringify((payload as ShareTodoPayload).todoIds) : undefined;

        const response = await fetch(url, {
          method: 'POST',
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(kind === 'to-do' ? { 'Content-Type': 'application/json' } : {}),
          },
          body,
        });

        if (!response.ok) {
          const message = await buildErrorMessage(response, t('view.export.fail'));
          throw new Error(message);
        }

        return true;
      } catch (error) {
        const message = formatApiErrorMessage((error as Error | null)?.message ?? '');
        setErrorMessage(message || null);
        return false;
      } finally {
        setPendingAction(null);
      }
    },
    [t, token],
  );

  // Запускает экспорт summary.
  const shareSummary = useCallback(
    async (payload: SharePayloadByKind['summary']) => sendShare('summary', payload),
    [sendShare],
  );

  // Запускает экспорт transcript.
  const shareTranscript = useCallback(
    async (payload: SharePayloadByKind['transcribe']) => sendShare('transcribe', payload),
    [sendShare],
  );

  // Запускает экспорт списка todo.
  const shareTodo = useCallback(
    async (payload: SharePayloadByKind['to-do']) => sendShare('to-do', payload),
    [sendShare],
  );

  // Вычисляет общий pending-флаг по наличию активного действия.
  const isPending = useMemo(() => pendingAction !== null, [pendingAction]);

  return {
    shareSummary,
    shareTranscript,
    shareTodo,
    pendingAction,
    isPending,
    errorMessage,
  };
};
