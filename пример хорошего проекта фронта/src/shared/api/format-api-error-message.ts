import i18n from '@/shared/config/i18n/i18n';
import type { ApiValidationErrorDetail } from './parse-api-error';

type ApiErrorTranslation = {
  key: string;
  fallback: string;
};

type FormatApiErrorMessageOptions = {
  namespace?: string;
  translations?: Record<string, ApiErrorTranslation>;
};

export type FormattableApiErrorDetail =
  | string
  | Array<ApiValidationErrorDetail | string>
  | undefined;

export const DEFAULT_API_ERROR_TRANSLATIONS: Record<string, ApiErrorTranslation> = {
  'Not Found': { key: 'api_errors.not_found', fallback: 'Не найдено' },
  'User not found': { key: 'api_errors.user_not_found', fallback: 'Пользователь не найден' },
  'Email not found': { key: 'api_errors.email_not_found', fallback: 'Email не найден' },
  'Invalid credentials': { key: 'api_errors.invalid_credentials', fallback: 'Неверные учетные данные' },
  'Invalid email or password': {
    key: 'api_errors.invalid_email_or_password',
    fallback: 'Неверный email или пароль',
  },
  'Email already exists': { key: 'api_errors.email_exists', fallback: 'Email уже существует' },
  'Email already registered': { key: 'api_errors.email_registered', fallback: 'Email уже зарегистрирован' },
  'Invalid token': { key: 'api_errors.invalid_token', fallback: 'Неверный токен' },
  'Token expired': { key: 'api_errors.token_expired', fallback: 'Токен истек' },
  'Invalid verification code': {
    key: 'api_errors.invalid_verification_code',
    fallback: 'Неверный код подтверждения',
  },
  'Code expired': { key: 'api_errors.code_expired', fallback: 'Код истек' },
  Unauthorized: { key: 'api_errors.unauthorized', fallback: 'Не авторизован' },
  Forbidden: { key: 'api_errors.forbidden', fallback: 'Доступ запрещен' },
  'Bad Request': { key: 'api_errors.bad_request', fallback: 'Неверный запрос' },
  'Internal Server Error': {
    key: 'api_errors.internal_server_error',
    fallback: 'Внутренняя ошибка сервера',
  },
  'Service Unavailable': { key: 'api_errors.service_unavailable', fallback: 'Сервис недоступен' },
  'An unexpected error occurred': {
    key: 'api_errors.unexpected_error',
    fallback: 'Произошла непредвиденная ошибка',
  },
};

const translateApiError = (
  message: string,
  {
    namespace = 'auth',
    translations = DEFAULT_API_ERROR_TRANSLATIONS,
  }: FormatApiErrorMessageOptions = {},
): string => {
  const translateEntry = (entry: ApiErrorTranslation) =>
    i18n.t(`${namespace}:${entry.key}`, { defaultValue: entry.fallback });

  const directMatch = translations[message];
  if (directMatch) {
    return translateEntry(directMatch);
  }

  const normalizedMessage = message.toLowerCase();

  for (const [english, translation] of Object.entries(translations)) {
    if (normalizedMessage.includes(english.toLowerCase())) {
      return translateEntry(translation);
    }
  }

  return message;
};

export const formatApiErrorMessage = (
  detail: FormattableApiErrorDetail,
  options?: FormatApiErrorMessageOptions,
): string | undefined => {
  if (!detail) {
    return undefined;
  }

  if (typeof detail === 'string') {
    return translateApiError(detail, options);
  }

  return detail
    .map((error) => {
      if (typeof error === 'string') {
        return translateApiError(error, options);
      }

      const field = Array.isArray(error.loc) ? error.loc[error.loc.length - 1] : undefined;
      const translatedMessage = translateApiError(error.msg ?? '', options);

      return field ? `${field}: ${translatedMessage}` : translatedMessage;
    })
    .filter(Boolean)
    .join(', ');
};
