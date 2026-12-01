import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useDisplayMedia } from '@/shared/hooks';
import { RecordingVideoPreview } from '../../ui/RecordingVideoPreview/RecordingVideoPreview';
import {
  type ScreenRecorderProps,
  type ScreenRecorderStartOptions,
} from '../StartRecordingModal/StartRecordingModal';
import { useCombinedMediaStream } from '../../model/hooks/use-combined-media-stream';
// import { useWebRTCRecorder } from './useWebRTCRecorder';
import { useWebSocketRecorder } from '../../model/hooks/use-web-socket-recorder';
import {
  hasTrackableMediaStream,
  logRecorderStreamTracks,
  reportRecorderAudioTracks,
} from './ScreenRecorder.helpers';

/**
 * Запускает захват экрана, собирает медиапотоки и передаёт запись в backend recorder.
 * @returns JSX скрытого video-элемента или preview активной записи.
 */
export const ScreenRecorder = ({
  isRecording,
  onStop,
  onError,
  onReady,
  meetingId,
  enableMicrophone = true,
}: ScreenRecorderProps) => {
  const { t } = useTranslation('meetings');
  const displayMedia = useDisplayMedia<HTMLVideoElement>({
    video: {
      frameRate: { ideal: 60, max: 60 },
      width: { ideal: 3840 },
      height: { ideal: 2160 },
    },
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      sampleRate: 44100,
    },
  });
  const hasStarted = useRef(false);
  const onReadyCalled = useRef(false);
  const meetingIdRef = useRef<string | null>(meetingId ?? null);

  // Держит актуальный meetingId в ref для асинхронного запуска записи.
  useEffect(() => {
    meetingIdRef.current = meetingId ?? null;
  }, [meetingId]);

  const combinedMedia = useCombinedMediaStream({ enableMicrophone });

  /*
  const webrtc = useWebRTCRecorder({
    meetingId,
    onError,
  });
  */
  const wsRecorder = useWebSocketRecorder({
    onError,
  });

  // Запускает захват экрана и подготовку объединённого медиапотока для backend recorder.
  const startCapture = useCallback(
    async (options?: ScreenRecorderStartOptions) => {
      if (hasStarted.current) {
        return;
      }

      hasStarted.current = true;

      try {
        await displayMedia.start();

        if (enableMicrophone) {
          try {
            await combinedMedia.startMicrophone();
          } catch (micError) {
            console.warn('Unable to capture microphone, continuing without it', micError);
          }
        }

        // Даёт браузеру время инициализировать поток перед чтением srcObject.
        await new Promise((resolve) => setTimeout(resolve, 100));

        const screenStream = displayMedia.ref.current?.srcObject;

        if (hasTrackableMediaStream(screenStream)) {
          const finalStream = combinedMedia.combineStreams(screenStream);
          const streamForBackend = new MediaStream(finalStream.getTracks());
          logRecorderStreamTracks(streamForBackend);
          reportRecorderAudioTracks(streamForBackend);

          if (streamForBackend.getVideoTracks().length === 0) {
            hasStarted.current = false;
            onError?.(t('recording.errors.no_video_tracks'));
            return;
          }

          if (options?.meetingId) {
            meetingIdRef.current = options.meetingId;
          }

          const activeMeetingId = meetingIdRef.current;
          if (!activeMeetingId) {
            hasStarted.current = false;
            const message = t('recording.errors.meeting_required');
            onError?.(message);
            throw new Error(message);
          }

          // await webrtc.startStreaming(streamForBackend, { meetingId: activeMeetingId });
          await wsRecorder.startRecording(streamForBackend, activeMeetingId);
        } else {
          console.error('Screen stream is unavailable or empty');
        }
      } catch (error) {
        console.error('Failed to start screen recording', error);
        hasStarted.current = false;
        throw error;
      }
    },
    [combinedMedia, displayMedia, enableMicrophone, onError, t, wsRecorder],
  );

  // Отдаёт наружу готовый callback старта записи только один раз.
  useEffect(() => {
    if (displayMedia.ref.current && onReady && !onReadyCalled.current) {
      onReadyCalled.current = true;
      onReady(startCapture);
    }
  }, [displayMedia.ref, onReady, startCapture]);

  // Останавливает backend recording и освобождает локальные медиа-ресурсы.
  const handleStop = async () => {
    hasStarted.current = false;

    // await webrtc.stopStreaming();
    await wsRecorder.stopRecording();

    combinedMedia.stopMicrophone();
    displayMedia.stop();
    onStop();
  };

  if (!displayMedia.supported) {
    return (
      <div className="fixed top-6 right-6 z-50 max-w-sm rounded-xl border border-border bg-fill-primary p-4 shadow-lg">
        <p className="text-sm text-text-tertiary">
          {t('recording.screen.unsupported')}{' '}
          <a
            href="https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia"
            rel="noreferrer"
            target="_blank"
            className="text-primary underline hover:no-underline"
          >
            MediaDevices.getDisplayMedia
          </a>
        </p>
      </div>
    );
  }

  if (!isRecording) {
    return <video ref={displayMedia.ref} autoPlay muted playsInline className="hidden" />;
  }

  return (
    <RecordingVideoPreview
      videoRef={displayMedia.ref}
      onStop={handleStop}
      className="h-48 w-80"
      isSharing={displayMedia.sharing}
    />
  );
};
