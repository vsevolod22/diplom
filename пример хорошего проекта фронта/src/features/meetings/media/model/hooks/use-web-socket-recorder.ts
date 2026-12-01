import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/features/auth';
import { extractWsEventContext, sanitizeWsLogPayload } from '@/shared/api/ws/sanitize-ws-log';
import { parseWsJsonMessage, sendWsJsonMessage } from '@/shared/api/ws/ws-json';
import { buildMeetingRecorderWsUrl } from '../modules/meeting-recorder-ws-url';
import {
  buildExpectedRecorderMessageContext,
  failWebSocketRecorder,
  isExpectedChunkAckMessage,
  isExpectedReadyMessage,
} from '../modules/web-socket-recorder-errors';
import {
  WsRecorderMessage,
  WsRecorderErrorMessage,
  WsRecorderAckEventMessage,
  WsRecorderHeaderAckMessage,
  WsRecorderFinalizeMessage,
} from '../modules/webrtc-recorder/types';

const TIMESLICE_MS = 1000;
const PROTOCOL_TIMEOUT_MS = 5000;
const MAX_CONTROL_ATTEMPTS = 3;
const SETTINGS_POLL_MS = 1000;
const FRAME_RATE_CHANGE_THRESHOLD = 1;
const PREFERRED_MIME_TYPE = 'video/webm;codecs=vp8,opus';
const MEDIA_RECORDER_DEBUG = false;

const debugRecorderLog = (...args: unknown[]) => {
  if (MEDIA_RECORDER_DEBUG) {
    console.info(...args);
  }
};

interface UseWebSocketRecorderOptions {
  onError?: (error: string) => void;
  onStatusChange?: (status: RecordingStatus) => void;
}

export type RecordingStatus = 'idle' | 'connecting' | 'recording' | 'stopping' | 'error';

interface VideoTrackSnapshot {
  width?: number;
  height?: number;
  frameRate?: number;
}

interface RecorderHeaderPayload {
  type: 'header';
  video_mime: string;
  audio_mime: string;
  timeslice_ms: number;
  codec: string;
}

const getCodecFromMimeType = (mimeType: string): string => {
  const normalized = mimeType.toLowerCase();

  if (normalized.includes('vp9')) return 'vp9';
  if (normalized.includes('vp8')) return 'vp8';
  if (normalized.includes('avc1') || normalized.includes('h264')) return 'h264';
  if (normalized.includes('h265') || normalized.includes('hevc')) return 'h265';

  return 'unknown';
};

const getVideoTrackSnapshot = (stream: MediaStream): VideoTrackSnapshot | null => {
  const [track] = stream.getVideoTracks();
  if (!track || typeof track.getSettings !== 'function') return null;

  const settings = track.getSettings();
  return {
    width: settings.width,
    height: settings.height,
    frameRate: settings.frameRate,
  };
};

const hasVideoTrackSnapshotChanged = (
  previous: VideoTrackSnapshot | null,
  next: VideoTrackSnapshot | null,
): boolean => {
  if (!previous || !next) return false;

  if (previous.width !== next.width) return true;
  if (previous.height !== next.height) return true;

  if (previous.frameRate !== undefined && next.frameRate !== undefined) {
    return Math.abs(previous.frameRate - next.frameRate) > FRAME_RATE_CHANGE_THRESHOLD;
  }

  return previous.frameRate !== next.frameRate;
};
export const useWebSocketRecorder = ({ onError, onStatusChange }: UseWebSocketRecorderOptions = {}) => {
  const { t } = useTranslation('meetings');
  const [status, setStatus] = useState<RecordingStatus>('idle');
  const statusRef = useRef<RecordingStatus>('idle');

  const socketRef = useRef<WebSocket | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);

  const seqRef = useRef(0);
  const streamIdRef = useRef<number | null>(null);
  const isFinalizingRef = useRef(false);
  const queueRef = useRef<Blob[]>([]);
  const protocolTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settingsMonitorRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const updateStatus = useCallback(
    (newStatus: RecordingStatus) => {
      setStatus(newStatus);
      statusRef.current = newStatus;
      onStatusChange?.(newStatus);
    },
    [onStatusChange],
  );

  const cleanup = useCallback(() => {
    if (protocolTimerRef.current) {
      clearTimeout(protocolTimerRef.current);
      protocolTimerRef.current = null;
    }
    if (settingsMonitorRef.current) {
      clearInterval(settingsMonitorRef.current);
      settingsMonitorRef.current = null;
    }
    if (socketRef.current) {
      socketRef.current.onclose = null;
      socketRef.current.onerror = null;
      socketRef.current.onmessage = null;
      socketRef.current.onopen = null;
      socketRef.current.close();
      socketRef.current = null;
    }
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.ondataavailable = null;
      mediaRecorderRef.current.onstop = null;

      if (mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    }

    mediaRecorderRef.current = null;
  }, []);

  const stopRecordingInternal = useCallback(() => {
    if (statusRef.current === 'idle' || statusRef.current === 'stopping') return;

    updateStatus('stopping');
    isFinalizingRef.current = true;

    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    } else {
      cleanup();
      updateStatus('idle');
    }
  }, [cleanup, updateStatus]);

  const startRecording = useCallback(
    async (stream: MediaStream, meetingId: string) => {
      if (statusRef.current !== 'idle' && statusRef.current !== 'error') {
        console.warn('Recorder is not idle');
        return;
      }

      updateStatus('connecting');
      seqRef.current = 0;
      streamIdRef.current = null;
      queueRef.current = [];
      isFinalizingRef.current = false;
      const accessToken = useAuthStore.getState().access_token;
      let url: string;

      try {
        url = buildMeetingRecorderWsUrl(meetingId, accessToken);
      } catch (error) {
        console.error('[WS Recorder] Failed to resolve URL', sanitizeWsLogPayload(error));
        updateStatus('error');
        onError?.(t('recording.errors.connection_error'));
        cleanup();
        return;
      }

      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch (error) {
        console.error('[WS Recorder] Failed to create socket', sanitizeWsLogPayload(error));
        updateStatus('error');
        onError?.(t('recording.errors.connection_error'));
        cleanup();
        return;
      }

      socketRef.current = ws;

      type Expecting =
        | 'server_init'
        | 'client_ready_ack'
        | 'header_ack'
        | 'ready'
        | 'ack'
        | 'finalize'
        | 'idle_cmd';
      let expecting: Expecting = 'server_init';
      let currentBlob: Blob | null = null;
      let currentChunkAttempts = 0;
      let clientReadyAttempts = 0;
      let headerAttempts = 0;
      let finalizeAttempts = 0;
      let activeHeaderPayload: RecorderHeaderPayload | null = null;
      let lastVideoSnapshot: VideoTrackSnapshot | null = null;
      let isRotatingStream = false;

      const clearProtocolTimer = () => {
        if (!protocolTimerRef.current) return;
        clearTimeout(protocolTimerRef.current);
        protocolTimerRef.current = null;
      };

      const failProtocol = (message: string, context?: unknown) => {
        clearProtocolTimer();
        console.error('[WS Recorder] Protocol error:', message, sanitizeWsLogPayload(context));
        onError?.(message);
        updateStatus('error');
        cleanup();
      };

      const armProtocolTimeout = (onTimeout: () => void) => {
        clearProtocolTimer();
        protocolTimerRef.current = setTimeout(() => {
          protocolTimerRef.current = null;
          onTimeout();
        }, PROTOCOL_TIMEOUT_MS);
      };

      const buildHeaderPayload = (
        recorder: MediaRecorder,
        requestedMimeType?: string,
      ): RecorderHeaderPayload => {
        const mimeType = recorder.mimeType || requestedMimeType || 'video/webm';

        return {
          type: 'header',
          video_mime: mimeType,
          audio_mime: 'audio/webm',
          timeslice_ms: TIMESLICE_MS,
          codec: getCodecFromMimeType(mimeType),
        };
      };

      const sendClientReady = () => {
        clientReadyAttempts++;
        sendWsJsonMessage(ws, { type: 'client_ready' });
        expecting = 'client_ready_ack';
        armProtocolTimeout(() => {
          if (clientReadyAttempts < MAX_CONTROL_ATTEMPTS) {
            sendClientReady();
            return;
          }
          failProtocol('client_ready ack timeout');
        });
      };

      const sendHeader = () => {
        if (!activeHeaderPayload) {
          failProtocol('header payload is missing');
          return;
        }

        headerAttempts++;
        sendWsJsonMessage(ws, activeHeaderPayload);
        expecting = 'header_ack';
        armProtocolTimeout(() => {
          if (headerAttempts < MAX_CONTROL_ATTEMPTS) {
            sendHeader();
            return;
          }
          failProtocol('header_ack timeout', activeHeaderPayload);
        });
      };

      const createRecorderAndSendHeader = () => {
        try {
          const options: MediaRecorderOptions = {
            mimeType: PREFERRED_MIME_TYPE,
          };
          let requestedMimeType = options.mimeType;

          if (!MediaRecorder.isTypeSupported(options.mimeType!)) {
            console.warn(`${options.mimeType} not supported, falling back to browser default`);
            delete options.mimeType;
            requestedMimeType = undefined;
          }

          const recorder = new MediaRecorder(stream, options);
          mediaRecorderRef.current = recorder;
          activeHeaderPayload = buildHeaderPayload(recorder, requestedMimeType);
          headerAttempts = 0;

          recorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) {
              queueRef.current.push(e.data);
              if (expecting === 'idle_cmd') {
                sendNextChunk();
              }
            }
          };

          recorder.onstop = () => {
            if ((isFinalizingRef.current || isRotatingStream) && expecting === 'idle_cmd') {
              sendNextChunk();
            }
          };

          sendHeader();
        } catch (err) {
          console.error('Failed to create MediaRecorder', sanitizeWsLogPayload(err));
          onError?.('MediaRecorder failed');
          cleanup();
          updateStatus('error');
        }
      };

      const requestStreamRotation = () => {
        if (isFinalizingRef.current || isRotatingStream) return;

        const recorder = mediaRecorderRef.current;
        if (!recorder || recorder.state !== 'recording') return;

        debugRecorderLog('[WS Recorder] Media settings changed, rotating stream header');
        isRotatingStream = true;
        recorder.stop();
      };

      const startSettingsMonitor = () => {
        if (settingsMonitorRef.current) return;

        lastVideoSnapshot = getVideoTrackSnapshot(stream);
        settingsMonitorRef.current = setInterval(() => {
          if (statusRef.current !== 'recording') return;

          const nextSnapshot = getVideoTrackSnapshot(stream);
          if (!hasVideoTrackSnapshotChanged(lastVideoSnapshot, nextSnapshot)) return;

          lastVideoSnapshot = nextSnapshot;
          requestStreamRotation();
        }, SETTINGS_POLL_MS);
      };

      const startAckedRecorder = () => {
        const recorder = mediaRecorderRef.current;
        if (!recorder || recorder.state !== 'inactive') return;

        recorder.start(TIMESLICE_MS);
        lastVideoSnapshot = getVideoTrackSnapshot(stream);
        startSettingsMonitor();

        if (statusRef.current !== 'recording') {
          updateStatus('recording');
        }
      };

      const sendFinalize = () => {
        finalizeAttempts++;
        expecting = 'finalize';
        sendWsJsonMessage(ws, { type: 'finalize' });
        armProtocolTimeout(() => {
          if (finalizeAttempts < MAX_CONTROL_ATTEMPTS) {
            sendFinalize();
            return;
          }
          failProtocol('finalize timeout');
        });
      };

      const sendCurrentChunkMeta = () => {
        if (!currentBlob) return;

        currentChunkAttempts++;
        sendWsJsonMessage(ws, { type: 'chunk', seq: seqRef.current });
        expecting = 'ready';
        armProtocolTimeout(() => {
          if (currentChunkAttempts < MAX_CONTROL_ATTEMPTS) {
            sendCurrentChunkMeta();
            return;
          }
          failProtocol('chunk ready timeout', { seq: seqRef.current, stream_id: streamIdRef.current });
        });
      };

      const failRecording = (label: string, context?: unknown) => {
        failWebSocketRecorder({
          label,
          context,
          errorMessage: t('recording.errors.connection_error'),
          clearFinalizing: () => {
            isFinalizingRef.current = false;
          },
          updateStatus,
          onError,
          cleanup,
        });
      };

      ws.onopen = () => {
        debugRecorderLog('[WS Recorder] Connected');
      };

      ws.onerror = (ev) => {
        failWebSocketRecorder({
          label: '[WS Recorder] Error',
          context: extractWsEventContext(ev),
          errorMessage: t('recording.errors.connection_error'),
          clearFinalizing: () => {
            isFinalizingRef.current = false;
          },
          updateStatus,
          onError,
          cleanup,
        });
      };

      ws.onclose = () => {
        clearProtocolTimer();
        debugRecorderLog('[WS Recorder] Closed');
        if (statusRef.current === 'recording' || statusRef.current === 'stopping') {
          updateStatus('idle');
        }
      };

      function sendNextChunk() {
        if (queueRef.current.length === 0) {
          currentBlob = null;

          if (isRotatingStream && !isFinalizingRef.current) {
            isRotatingStream = false;
            streamIdRef.current = null;
            createRecorderAndSendHeader();
            return;
          }

          if (isFinalizingRef.current) {
            sendFinalize();
          } else {
            expecting = 'idle_cmd';
          }
          return;
        }

        currentBlob = queueRef.current[0];
        currentChunkAttempts = 0;
        sendCurrentChunkMeta();
      }

      armProtocolTimeout(() => failProtocol('server_init timeout'));

      ws.onmessage = async (ev) => {
        const msg = parseWsJsonMessage<WsRecorderMessage>(ev.data, {
          errorLabel: 'Failed to parse WS msg',
        });
        if (!msg) {
          return;
        }

        if (msg.type === 'error') {
          const err = msg as WsRecorderErrorMessage;
          failWebSocketRecorder({
            label: '[WS Recorder] Server error:',
            context: err,
            errorMessage: err.message || 'Protocol error',
            clearFinalizing: () => {
              isFinalizingRef.current = false;
            },
            updateStatus,
            onError,
            cleanup,
          });
          return;
        }

        switch (expecting) {
          case 'server_init':
            if (msg.type === 'server_init') {
              debugRecorderLog('[WS Recorder] Server init received', msg);
              clearProtocolTimer();
              sendClientReady();
            }
            break;

          case 'client_ready_ack':
            if (msg.type === 'ack' && 'event' in msg && (msg as WsRecorderAckEventMessage).event === 'client_ready') {
              clearProtocolTimer();
              createRecorderAndSendHeader();
            }
            break;

          case 'header_ack':
            if (msg.type === 'header_ack') {
              const headerAck = msg as WsRecorderHeaderAckMessage;
              if (typeof headerAck.stream_id !== 'number') {
                failRecording('[WS Recorder] Unexpected header ack', msg);
                return;
              }

              clearProtocolTimer();
              streamIdRef.current = headerAck.stream_id;
              debugRecorderLog('[WS Recorder] Header ack, stream_id:', headerAck.stream_id);
              startAckedRecorder();

              if (queueRef.current.length > 0) {
                sendNextChunk();
              } else {
                expecting = 'idle_cmd';
              }
            }
            break;

          case 'ready':
            if (msg.type === 'ready') {
              if (!isExpectedReadyMessage(msg, seqRef.current, streamIdRef.current)) {
                failRecording(
                  '[WS Recorder] Unexpected ready message',
                  buildExpectedRecorderMessageContext({
                    expectedSeq: seqRef.current,
                    expectedStreamId: streamIdRef.current,
                    message: msg,
                  }),
                );
                return;
              }

              clearProtocolTimer();
              if (currentBlob) {
                try {
                  ws.send(currentBlob);
                  expecting = 'ack';
                  armProtocolTimeout(() => {
                    if (currentChunkAttempts < MAX_CONTROL_ATTEMPTS) {
                      sendCurrentChunkMeta();
                      return;
                    }
                    failProtocol('chunk ack timeout', { seq: seqRef.current, stream_id: streamIdRef.current });
                  });
                } catch (error) {
                  failRecording('[WS Recorder] Failed to send chunk binary', error);
                }
              }
            }
            break;

          case 'ack':
            if (msg.type === 'ack') {
              if (!isExpectedChunkAckMessage(msg, seqRef.current, streamIdRef.current)) {
                failRecording(
                  '[WS Recorder] Unexpected chunk ack',
                  buildExpectedRecorderMessageContext({
                    expectedSeq: seqRef.current,
                    expectedStreamId: streamIdRef.current,
                    message: msg,
                  }),
                );
                return;
              }

              clearProtocolTimer();
              queueRef.current.shift();
              currentBlob = null;
              seqRef.current++;

              if (queueRef.current.length > 0 || isFinalizingRef.current) {
                sendNextChunk();
              } else {
                expecting = 'idle_cmd';
              }
            }
            break;

          case 'finalize':
            if (msg.type === 'finalize') {
              const finalize = msg as WsRecorderFinalizeMessage;
              if (finalize.ok === false) {
                failRecording('[WS Recorder] Finalize failed', msg);
                return;
              }

              clearProtocolTimer();
              debugRecorderLog('[WS Recorder] Finalize OK');
              cleanup();
              updateStatus('idle');
            }
            break;

          case 'idle_cmd':
            break;
        }
      };
    },
    [t, onError, updateStatus, cleanup],
  );

  return {
    startRecording,
    stopRecording: stopRecordingInternal,
    status,
  };
};
