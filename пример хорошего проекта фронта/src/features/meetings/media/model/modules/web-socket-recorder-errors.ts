import { sanitizeWsLogPayload } from '@/shared/api/ws/sanitize-ws-log';
import {
  WsRecorderAckChunkMessage,
  WsRecorderMessage,
  WsRecorderReadyMessage,
} from './webrtc-recorder/types';

interface ExpectedRecorderMessageContextOptions {
  expectedSeq: number;
  expectedStreamId: number | null;
  message: WsRecorderMessage;
}

interface FailWebSocketRecorderOptions {
  label: string;
  context?: unknown;
  errorMessage: string;
  clearFinalizing: () => void;
  updateStatus: (status: 'error') => void;
  onError?: (error: string) => void;
  cleanup: () => void;
}

export const failWebSocketRecorder = ({
  label,
  context,
  errorMessage,
  clearFinalizing,
  updateStatus,
  onError,
  cleanup,
}: FailWebSocketRecorderOptions) => {
  console.error(label, sanitizeWsLogPayload(context));
  clearFinalizing();
  updateStatus('error');
  onError?.(errorMessage);
  cleanup();
};

export const buildExpectedRecorderMessageContext = ({
  expectedSeq,
  expectedStreamId,
  message,
}: ExpectedRecorderMessageContextOptions) => ({
  expectedSeq,
  expectedStreamId,
  message,
});

export const isExpectedReadyMessage = (
  msg: WsRecorderMessage,
  expectedSeq: number,
  expectedStreamId: number | null,
): msg is WsRecorderReadyMessage => {
  return (
    msg.type === 'ready' &&
    typeof msg.seq === 'number' &&
    typeof msg.stream_id === 'number' &&
    msg.seq === expectedSeq &&
    msg.stream_id === expectedStreamId
  );
};

export const isExpectedChunkAckMessage = (
  msg: WsRecorderMessage,
  expectedSeq: number,
  expectedStreamId: number | null,
): msg is WsRecorderAckChunkMessage => {
  return (
    msg.type === 'ack' &&
    typeof msg.ok === 'boolean' &&
    typeof msg.seq === 'number' &&
    typeof msg.stream_id === 'number' &&
    msg.ok &&
    msg.seq === expectedSeq &&
    msg.stream_id === expectedStreamId
  );
};
