const THREAD_ID_PREVIEW_MAX_LENGTH = 16;
const THREAD_ID_PREVIEW_HEAD_LENGTH = 8;
const THREAD_ID_PREVIEW_TAIL_LENGTH = 4;

export const formatAiChatThreadIdPreview = (threadId: string): string => {
  if (threadId.length <= THREAD_ID_PREVIEW_MAX_LENGTH) {
    return threadId;
  }

  return `${threadId.slice(0, THREAD_ID_PREVIEW_HEAD_LENGTH)}...${threadId.slice(-THREAD_ID_PREVIEW_TAIL_LENGTH)}`;
};
