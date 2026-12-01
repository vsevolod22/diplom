import { parseApiError } from '@/shared/api/parse-api-error';
import type { UseFormSetError } from 'react-hook-form';
import type { UpdateUserFormValues } from '../form/settings-form';

const getSettingsFieldNameFromApiLoc = (
  location: Array<string | number>,
): keyof UpdateUserFormValues | null => {
  const fieldName = [...location].reverse().find((item): item is string => typeof item === 'string');

  if (fieldName === 'full_name') {
    return 'userName';
  }

  if (fieldName === 'email') {
    return 'userEmail';
  }

  return null;
};

/**
 * Переносит серверные ошибки обновления профиля в поля RHF или в root-ошибку формы.
 */
export const applyUpdateUserSubmitError = (
  error: unknown,
  setError: UseFormSetError<UpdateUserFormValues>,
): void => {
  const parsedError = parseApiError(error);

  if (Array.isArray(parsedError.detail)) {
    let hasMappedFieldError = false;

    parsedError.detail.forEach((detail) => {
      const fieldName = getSettingsFieldNameFromApiLoc(detail.loc);

      if (!fieldName) {
        return;
      }

      hasMappedFieldError = true;
      setError(fieldName, {
        type: 'server',
        message: detail.msg,
      });
    });

    if (hasMappedFieldError) {
      return;
    }
  }

  setError('root.server', {
    type: 'server',
    message: parsedError.message ?? 'settings_error',
  });
};
