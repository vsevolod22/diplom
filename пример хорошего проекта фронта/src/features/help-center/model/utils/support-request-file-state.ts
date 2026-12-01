import {
  SUPPORT_REQUEST_FILE_ERROR_MESSAGE_KEYS,
  SUPPORT_REQUEST_FILE_REJECTION_MESSAGES,
  SUPPORT_REQUEST_TRANSLATION_KEY_PATTERN,
} from '../constants/support-request';

interface ResolveSupportRequestFileChangeOptions {
  // Файлы, выбранные пользователем.
  files: readonly File[];
  // Верхняя граница размера файла в байтах.
  maxAttachmentSizeBytes: number;
}

interface SupportRequestFileChangeState {
  // Файлы, которые можно оставить в форме.
  nextFiles: File[];
  // Message key ошибки, если часть файлов пришлось отбросить.
  errorMessageKey: string | null;
}

/**
 * Разрешает состояние списка файлов обращения после выбора файлов в UI.
 * @param options Выбранные файлы и ограничение по размеру в байтах.
 * @returns Следующий список файлов и message key ошибки для RHF, если среди файлов есть неподходящие.
 */
export const resolveSupportRequestFileChange = ({
  files,
  maxAttachmentSizeBytes,
}: ResolveSupportRequestFileChangeOptions): SupportRequestFileChangeState => {
  // Отбрасываем файлы, которые превышают лимит.
  const nextFiles = files.filter((file) => file.size <= maxAttachmentSizeBytes);
  // Если количество файлов изменилось, значит часть из них была отклонена.
  const hasRejectedFiles = nextFiles.length !== files.length;

  return {
    nextFiles,
    errorMessageKey: hasRejectedFiles ? SUPPORT_REQUEST_FILE_ERROR_MESSAGE_KEYS.tooLarge : null,
  };
};

/**
 * Приводит reject-сообщение shared FileUpload к key форменной ошибки.
 * @param message Сырое сообщение из shared FileUpload boundary.
 * @returns Message key, пригодный для RHF + i18n на уровне UI.
 */
export const resolveSupportRequestFileRejectMessage = (message: string): string =>
  normalizeSupportRequestFileRejectMessageKey(message);

const normalizeSupportRequestFileRejectMessageKey = (message: string): string => {
  // Переводим точную причину превышения размера в message key формы.
  if (message === SUPPORT_REQUEST_FILE_REJECTION_MESSAGES.tooLarge) {
    return SUPPORT_REQUEST_FILE_ERROR_MESSAGE_KEYS.tooLarge;
  }

  // Неизвестные или пустые причины сводим к общему сообщению об ошибке.
  if (message === SUPPORT_REQUEST_FILE_REJECTION_MESSAGES.invalidType || !message) {
    return SUPPORT_REQUEST_FILE_ERROR_MESSAGE_KEYS.invalidDefault;
  }

  // Если message уже выглядит как translation key, оставляем его без изменений.
  return SUPPORT_REQUEST_TRANSLATION_KEY_PATTERN.test(message)
    ? message
    : SUPPORT_REQUEST_FILE_ERROR_MESSAGE_KEYS.invalidDefault;
};
