import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { useAuthStore } from '@/features/auth';
import { ScreenRecorder } from '../media';
import {
  isMeetingDetailQueryKey,
  isMeetingListQueryKey,
  isProjectMeetingsQueryKey,
} from '@/features/meetings/core';

import {
  type MeetingAutorecordCommandMessage,
  type MeetingAutorecordTriggerPayload,
} from './model/meeting-autorecord-commands.service';
import { useMeetingAutorecordCommandsSocket } from './model/use-meeting-autorecord-commands-socket';
import { MeetingAutorecordPrompt } from './ui/MeetingAutorecordPrompt';

interface PendingAutorecordRequest {
  correlationId: string;
  payload: MeetingAutorecordTriggerPayload;
}

export const MeetingAutorecordController = () => {
  const { t } = useTranslation('meetings');
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((state) => state.access_token);

  const [promptRequest, setPromptRequest] = useState<PendingAutorecordRequest | null>(null);
  const [pendingAutorecord, setPendingAutorecord] = useState<PendingAutorecordRequest | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [startScreenCapture, setStartScreenCapture] = useState<
    ((options?: { meetingId?: string }) => Promise<void>) | null
  >(null);
  const [isStarting, setIsStarting] = useState(false);

  const activeCorrelationIdRef = useRef<string | null>(null);
  const hasLaunchedCaptureRef = useRef(false);

  const resetAutorecordState = useCallback(() => {
    console.info('[autorecord] Сбрасываем локальное состояние автозаписи');
    setPendingAutorecord(null);
    setIsStarting(false);
    setIsRecording(false);
    setStartScreenCapture(null);
    hasLaunchedCaptureRef.current = false;
    activeCorrelationIdRef.current = null;
  }, []);

  const handleAutorecordError = useCallback(
    (message: string) => {
      console.error('[autorecord] Ошибка автозаписи', { message });
      toast.error(message);
      resetAutorecordState();
    },
    [resetAutorecordState],
  );

  const handleIncomingTrigger = useCallback(
    (message: MeetingAutorecordCommandMessage) => {
      console.info('[autorecord] Обрабатываем входящую команду', {
        correlationId: message.correlationId,
        meetingId: message.payload.meetingId,
        scheduledStartAt: message.payload.scheduledStartAt,
        provider: message.payload.provider,
      });

      if (message.correlationId === activeCorrelationIdRef.current) {
        console.info('[autorecord] Игнорируем повтор команды с тем же correlationId', {
          correlationId: message.correlationId,
        });
        return;
      }

      if (pendingAutorecord || isRecording) {
        console.info('[autorecord] Игнорируем команду: запись уже запущена или ожидает старт', {
          correlationId: message.correlationId,
          hasPendingAutorecord: Boolean(pendingAutorecord),
          isRecording,
        });
        return;
      }

      activeCorrelationIdRef.current = message.correlationId;
      console.info('[autorecord] Открываем модалку автозаписи', {
        correlationId: message.correlationId,
        meetingId: message.payload.meetingId,
      });
      setPromptRequest({
        correlationId: message.correlationId,
        payload: message.payload,
      });
    },
    [isRecording, pendingAutorecord],
  );

  useMeetingAutorecordCommandsSocket({
    accessToken,
    onTrigger: handleIncomingTrigger,
  });

  const handlePromptCancel = useCallback(() => {
    console.info('[autorecord] Пользователь отложил автозапись');
    setPromptRequest(null);
    setIsStarting(false);
    activeCorrelationIdRef.current = null;
  }, []);

  const handlePromptConfirm = useCallback(() => {
    if (!promptRequest) {
      console.warn('[autorecord] Подтверждение автозаписи вызвано без активного запроса');
      return;
    }

    console.info('[autorecord] Пользователь подтвердил автозапись', {
      correlationId: promptRequest.correlationId,
      meetingId: promptRequest.payload.meetingId,
    });
    setIsStarting(true);
    setPromptRequest(null);
    setPendingAutorecord(promptRequest);
    setIsRecording(true);
  }, [promptRequest]);

  useEffect(() => {
    if (!pendingAutorecord || !isRecording || !startScreenCapture || hasLaunchedCaptureRef.current) {
      return;
    }

    hasLaunchedCaptureRef.current = true;
    console.info('[autorecord] Запускаем захват экрана', {
      correlationId: pendingAutorecord.correlationId,
      meetingId: pendingAutorecord.payload.meetingId,
    });

    void startScreenCapture({ meetingId: pendingAutorecord.payload.meetingId })
      .then(() => {
        console.info('[autorecord] Захват экрана успешно запущен', {
          correlationId: pendingAutorecord.correlationId,
          meetingId: pendingAutorecord.payload.meetingId,
        });
        setIsStarting(false);
      })
      .catch(() => {
        hasLaunchedCaptureRef.current = false;
        handleAutorecordError(
          t('recording.autorecord.errors.start_failed', {
            defaultValue: 'Не удалось начать запись встречи.',
          }),
        );
      });
  }, [handleAutorecordError, isRecording, pendingAutorecord, startScreenCapture, t]);

  const handleStopRecording = useCallback(() => {
    console.info('[autorecord] Запись остановлена пользователем или системой');
    const meetingId = pendingAutorecord?.payload.meetingId;

    void queryClient.invalidateQueries({
      predicate: (query) =>
        isProjectMeetingsQueryKey(query.queryKey) ||
        isMeetingListQueryKey(query.queryKey) ||
        isMeetingDetailQueryKey(query.queryKey, meetingId),
    });

    toast.success(
      t('recording.autorecord.toast.recording_stopped', {
        defaultValue: 'Запись завершена и отправлена на обработку.',
      }),
    );
    resetAutorecordState();
  }, [pendingAutorecord?.payload.meetingId, queryClient, resetAutorecordState, t]);

  const handleRecorderReady = useCallback((startCapture: (options?: { meetingId?: string }) => Promise<void>) => {
    console.info('[autorecord] ScreenRecorder готов к запуску');
    setStartScreenCapture(() => startCapture);
  }, []);

  return (
    <>
      <MeetingAutorecordPrompt
        open={Boolean(promptRequest)}
        payload={promptRequest?.payload ?? null}
        onConfirm={handlePromptConfirm}
        onCancel={handlePromptCancel}
        isStarting={isStarting}
      />
      {(Boolean(pendingAutorecord) || isRecording) && (
        <ScreenRecorder
          isRecording={isRecording}
          meetingId={pendingAutorecord?.payload.meetingId}
          onReady={handleRecorderReady}
          onStop={handleStopRecording}
          onError={handleAutorecordError}
        />
      )}
    </>
  );
};
