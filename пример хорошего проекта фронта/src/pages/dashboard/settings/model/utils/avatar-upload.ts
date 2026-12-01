import { parseApiError, type ApiValidationErrorDetail } from '@/shared/api/parse-api-error';
import {
  AVATAR_IMAGE_TYPES,
  AVATAR_UPLOAD_ERROR_HINTS,
  type AvatarImageType,
  type AvatarUploadMessageKey,
} from '../constants/avatar-upload';

const isAvatarImageType = (value: string): value is AvatarImageType =>
  (AVATAR_IMAGE_TYPES as readonly string[]).includes(value);

const getAvatarUploadErrorMessage = (details: ApiValidationErrorDetail[] | string | undefined): string => {
  if (typeof details === 'string') {
    return details;
  }

  if (!Array.isArray(details)) {
    return '';
  }

  return details
    .map((detail) => detail.msg)
    .join(' ')
    .trim();
};

/**
 * Проверяет, что выбранный файл подходит для загрузки аватара.
 */
export const isAvatarUploadFile = (file: File): boolean => file.type.startsWith('image/');

/**
 * Определяет тип файла для transport payload загрузки аватара.
 */
export const getAvatarImageTypeFromFile = (file: File): AvatarImageType => {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';

  return isAvatarImageType(extension) ? extension : 'png';
};

/**
 * Подбирает ключ локализации для ошибки загрузки аватара.
 */
export const getAvatarUploadErrorMessageKey = (error: unknown): AvatarUploadMessageKey => {
  const parsedError = parseApiError(error);

  if (parsedError.status === 422) {
    return 'messages.avatar_file_size_exceeds_5mb';
  }

  const normalizedMessage =
    getAvatarUploadErrorMessage(parsedError.detail || parsedError.message)?.toLowerCase() ?? '';

  if (
    parsedError.status === 413 ||
    AVATAR_UPLOAD_ERROR_HINTS.some((hint) => normalizedMessage.includes(hint))
  ) {
    return 'messages.avatar_invalid_format_or_too_large';
  }

  return 'messages.avatar_upload_error';
};
