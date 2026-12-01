// Максимальный размер одного вложения в мегабайтах.
export const SUPPORT_REQUEST_ATTACHMENT_SIZE_MB = 50;
// Максимальный размер одного вложения в байтах.
export const SUPPORT_REQUEST_ATTACHMENT_SIZE_BYTES = SUPPORT_REQUEST_ATTACHMENT_SIZE_MB * 1024 * 1024;

// Message keys для ошибок валидации файлов.
export const SUPPORT_REQUEST_FILE_ERROR_MESSAGE_KEYS = {
  invalid: 'validation.invalid_file',
  invalidDefault: 'validation.invalid_file_default',
  tooLarge: 'validation.file_too_large',
} as const;

// Сырые сообщения от shared FileUpload boundary.
export const SUPPORT_REQUEST_FILE_REJECTION_MESSAGES = {
  tooLarge: 'File too large',
  invalidType: 'File type not accepted',
} as const;

// Паттерн, который определяет, похоже ли сообщение на translation key.
export const SUPPORT_REQUEST_TRANSLATION_KEY_PATTERN = /^[a-z0-9_-]+(?::[a-z0-9_-]+)?(?:\.[a-z0-9_-]+)+$/i;
