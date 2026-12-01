export interface WsRecorderMessage {
  type: string;
  [key: string]: unknown;
}

export interface WsRecorderAckEventMessage extends WsRecorderMessage {
  type: 'ack';
  event: string;
}

export interface WsRecorderHeaderAckMessage extends WsRecorderMessage {
  type: 'header_ack';
  stream_id: number;
}

export interface WsRecorderReadyMessage extends WsRecorderMessage {
  type: 'ready';
  seq: number;
  stream_id: number;
}

export interface WsRecorderAckChunkMessage extends WsRecorderMessage {
  type: 'ack';
  ok: boolean;
  seq: number;
  stream_id: number;
  bytes: number;
  duplicate: boolean;
}

export interface WsRecorderFinalizeMessage extends WsRecorderMessage {
  type: 'finalize';
  ok?: boolean;
  meeting_id?: string;
}

export interface WsRecorderErrorMessage extends WsRecorderMessage {
  type: 'error';
  message: string;
  stream_id?: number;
}
