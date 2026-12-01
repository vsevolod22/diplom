import { FormError, Input } from '@/shared/ui';
import { translateFormErrorMessage } from '@/shared/utils';
import { useFormContext, useFormState, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import {
  type ShareMeetingDialogFormValues,
  isShareMeetingDialogEmailAction,
} from '../model/form/share-meeting-dialog-form';

// Поле email, отображаемое только для действия отправки по почте.
export const EmailField = () => {
  const { t } = useTranslation('share');
  const { control, register } = useFormContext<ShareMeetingDialogFormValues>();
  const action = useWatch({ control, name: 'action' });
  const { errors } = useFormState({ control, name: 'email' });

  if (!isShareMeetingDialogEmailAction(action)) {
    return null;
  }

  return (
    <div className="space-y-4">
      <div className="font-medium text-base text-text-tertiary leading-6">{t('email.label')}</div>
      <Input type="email" placeholder={t('email.placeholder')} {...register('email')} />
      <FormError message={translateFormErrorMessage(errors.email?.message, t)} />
    </div>
  );
};
