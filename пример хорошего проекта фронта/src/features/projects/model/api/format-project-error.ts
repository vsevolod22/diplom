import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import type { ApiValidationErrorDetail } from '@/shared/api/parse-api-error';

export function formatErrorMessage(
  detail: string | Array<ApiValidationErrorDetail | string> | undefined,
): string | undefined {
  return formatApiErrorMessage(detail);
}
