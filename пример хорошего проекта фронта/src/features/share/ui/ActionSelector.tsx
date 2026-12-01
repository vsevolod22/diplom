import { Controller, useFormContext } from 'react-hook-form';
import { RadioGroup, RadioGroupItem } from '@/shared/ui';
import { useTranslation } from 'react-i18next';

import { ACTION_OPTIONS } from '../model/constants/constants';
import type { ShareMeetingDialogFormValues } from '../model/form/share-meeting-dialog-form';

// Поле выбора действия: отправка по почте или скачивание.
export const ActionSelector = () => {
  const { t } = useTranslation('share');
  const { control } = useFormContext<ShareMeetingDialogFormValues>();

  return (
    <fieldset className="space-y-4">
      <legend className="font-medium text-base text-text-tertiary leading-6">{t('action.label')}</legend>
      <Controller
        control={control}
        name="action"
        render={({ field }) => (
          <RadioGroup value={field.value} onValueChange={field.onChange} className="flex flex-row gap-3">
            {ACTION_OPTIONS.map((option) => (
              <label key={option.value} className="flex items-center gap-3">
                <RadioGroupItem value={option.value} id={`share-action-${option.value}`} />
                <span className="font-medium text-base text-text-tertiary leading-6">
                  {t(`action.${option.value}`)}
                </span>
              </label>
            ))}
          </RadioGroup>
        )}
      />
    </fieldset>
  );
};
