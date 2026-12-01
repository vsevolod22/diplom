import { toast } from 'sonner';
import type { FieldValues, UseFormSetError } from 'react-hook-form';

type FormErrorTranslator = (messageKey: string) => unknown;

// Нормализует RHF error.message к строке, если сообщение пригодно для показа или перевода.
export const getFormErrorMessage = (message: unknown): string | undefined =>
  typeof message === 'string' ? message : undefined;

// Достаёт приоритетную root-ошибку формы, включая root.server из submit-time сценариев.
export const getFormRootErrorMessage = (rootError: unknown): string | undefined => {
  if (!rootError || typeof rootError !== 'object') {
    return undefined;
  }

  const normalizedRootError = rootError as {
    message?: unknown;
    server?: { message?: unknown };
  };

  return (
    getFormErrorMessage(normalizedRootError.server?.message) ??
    getFormErrorMessage(normalizedRootError.message)
  );
};

interface SetFormRootServerErrorOptions<TFieldValues extends FieldValues> {
  setError: UseFormSetError<TFieldValues>;
  message: string;
  toastMessage?: string;
}

// Кладёт submit-time ошибку в root.server и при необходимости дублирует её в toast.
export const setFormRootServerError = <TFieldValues extends FieldValues>({
  setError,
  message,
  toastMessage,
}: SetFormRootServerErrorOptions<TFieldValues>): void => {
  setError('root.server', {
    type: 'server',
    message,
  });

  if (toastMessage) {
    toast.error(toastMessage);
  }
};

// Переводит RHF error.message через переданный translator и возвращает строку для UI.
export const translateFormErrorMessage = (
  message: unknown,
  translate: FormErrorTranslator,
): string | undefined => {
  const messageKey = getFormErrorMessage(message);
  if (!messageKey) {
    return undefined;
  }

  const translated = translate(messageKey);
  return typeof translated === 'string' ? translated : messageKey;
};
