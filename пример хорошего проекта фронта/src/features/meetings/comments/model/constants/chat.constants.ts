export const MEETING_CHAT_QUERY_KEY = (meetingId: string) => ['meeting-chat', meetingId] as const;

export const CHAT_RECONNECT_BASE_DELAY_MS = 3_000;
export const CHAT_RECONNECT_MAX_DELAY_MS = 30_000;
export const CHAT_MAX_RECONNECT_ATTEMPTS = 5;

export const CHAT_REQUEST_TIMEOUT_MS = 10_000;

export const CHAT_WS_PATH = '/ws/meeting';

export const CHAT_PENDING_QUEUE_MAX_SIZE = 20;

export const COMMENT_QUOTE_TAG = 'comment-quote';
