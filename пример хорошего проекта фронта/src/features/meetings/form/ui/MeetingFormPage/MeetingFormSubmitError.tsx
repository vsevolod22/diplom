import { useTranslation } from 'react-i18next';

import { FormError } from '@/shared/ui';

interface MeetingFormSubmitErrorProps {
  /** Ключ перевода или текст ошибки отправки формы. */
  message?: string;
}

/**
 * Унифицированный вывод ошибки отправки формы под блоком действий.
 */
export const MeetingFormSubmitError = ({ message }: MeetingFormSubmitErrorProps) => {
  const { t } = useTranslation('meetings');

  return (
    <FormError
      message={message ? t(message, { defaultValue: message }) : undefined}
      className="text-center"
    />
  );
};
