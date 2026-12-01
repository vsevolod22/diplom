import { parseApiError } from '@/shared/api/parse-api-error';

export const resolveAdminAppSupportErrorMessage = (error: unknown): string | undefined => {
  const parsedError = parseApiError(error);

  if (typeof parsedError.detail === 'string') {
    return parsedError.detail;
  }

  return parsedError.message;
};
