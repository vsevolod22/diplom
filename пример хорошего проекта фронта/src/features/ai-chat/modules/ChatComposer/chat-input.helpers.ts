const CHAT_INPUT_MIN_HEIGHT = 40;
const CHAT_INPUT_MAX_HEIGHT = 200;

export const resolveAiChatTextareaHeight = (scrollHeight: number): number =>
  Math.min(Math.max(scrollHeight, CHAT_INPUT_MIN_HEIGHT), CHAT_INPUT_MAX_HEIGHT);
