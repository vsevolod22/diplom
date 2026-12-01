import { parseApiError } from '@/shared/api/parse-api-error';

export const normalizeCompanyParticipantString = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();

  return normalized.length > 0 ? normalized : null;
};

export const isValidCompanyParticipantEmail = (value: string) => {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
};

export const resolveCompanyParticipantsErrorMessage = (error: unknown): string | undefined => {
  const parsedError = parseApiError(error);

  if (typeof parsedError.detail === 'string') {
    return parsedError.detail;
  }

  return parsedError.message;
};
