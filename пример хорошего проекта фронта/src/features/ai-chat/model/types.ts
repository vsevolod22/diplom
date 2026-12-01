export type AiChatConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error'
  | 'closed';

export interface AiChatWsSubscribeMessage {
  type: 'subscribe';
  message_id: string;
}

export interface AiChatWsDeltaPayload {
  delta: string;
  index: number;
}

export interface AiChatWsDonePayload {
  answer: string;
  thread_id: string;
  message_id?: string;
  tenant_id?: string;
  user_id?: string;
  sources?: any[];
  usage?: {
    total_tokens?: number;
    ttft_ms?: number;
    total_ms?: number;
  };
}

export interface AiChatWsErrorPayload {
  error_message: string;
}

export interface AiChatSendMessageRequest {
  meeting_id?: string | null;
  message: string;
  project_id?: string | null;
  tenant_id: string;
  thread_id?: string;
  user_id: string;
}

export interface AiChatSendMessageResponse {
  assistant_message_id: string;
  status?: string;
  thread_id: string;
  user_message_id?: string;
}

export type AiChatIncomingMessage =
  | { type: 'chat_delta'; message_id: string; data: AiChatWsDeltaPayload }
  | { type: 'chat_done'; message_id: string; data: AiChatWsDonePayload }
  | { type: 'chat_error'; message_id: string; data: AiChatWsErrorPayload }
  | { type: 'ping'; timestamp?: string };

export type AiChatOutgoingMessage = AiChatWsSubscribeMessage;

export type AiChatUiMessageRole = 'user' | 'assistant' | 'status' | 'error';

export interface AiChatUiMessage {
  id: string;
  role: AiChatUiMessageRole;
  text: string;
  timestamp?: string;
  isStreaming?: boolean;
  disableAnimation?: boolean;
}
