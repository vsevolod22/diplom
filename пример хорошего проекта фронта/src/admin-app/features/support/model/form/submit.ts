import { parseApiError } from '@/shared/api/parse-api-error';
import type { UseFormSetError } from 'react-hook-form';
import type { AdminAppSupportStatusUpdateFormValues } from './schema';

const resolveAdminAppSupportFieldNameFromApiLoc = (
  loc: Array<string | number>,
): keyof AdminAppSupportStatusUpdateFormValues | null => {
  const fieldName = [...loc].reverse().find((item): item is string => typeof item === 'string');

  if (fieldName === 'status' || fieldName === 'owner' || fieldName === 'note') {
    return fieldName;
  }

  return null;
};

export const applyAdminAppSupportStatusServerErrors = ({
  error,
  fallbackMessage,
  setError,
}: {
  error: unknown;
  fallbackMessage: string;
  setError: UseFormSetError<AdminAppSupportStatusUpdateFormValues>;
}): void => {
  const parsedError = parseApiError(error);

  if (Array.isArray(parsedError.detail)) {
    let hasMappedFieldError = false;

    parsedError.detail.forEach((detail) => {
      const fieldName = resolveAdminAppSupportFieldNameFromApiLoc(detail.loc);

      if (!fieldName) {
        return;
      }

      hasMappedFieldError = true;
      setError(fieldName, {
        message: detail.msg,
        type: 'server',
      });
    });

    if (hasMappedFieldError) {
      return;
    }
  }

  setError('root.server', {
    message: parsedError.message ?? fallbackMessage,
    type: 'server',
  });
};
