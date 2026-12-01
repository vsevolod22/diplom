import { Controller, useFormContext } from 'react-hook-form';
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui';
import { useTranslation } from 'react-i18next';

import { FORMAT_OPTIONS } from '../model/constants/constants';
import type { ShareMeetingDialogFormValues } from '../model/form/share-meeting-dialog-form';

// Поле выбора формата экспортируемого файла.
export const FormatToggle = () => {
  const { t } = useTranslation('share');
  const { control } = useFormContext<ShareMeetingDialogFormValues>();

  return (
    <fieldset className="space-y-4">
      <legend className="font-medium text-base text-text-tertiary leading-6">{t('format.label')}</legend>
      <Controller
        control={control}
        name="format"
        render={({ field }) => (
          <ToggleGroup
            type="single"
            value={field.value}
            onValueChange={(nextValue) => {
              if (nextValue) {
                field.onChange(nextValue);
              }
            }}
            className="flex flex-wrap gap-2 sm:flex-nowrap sm:gap-3"
          >
            {FORMAT_OPTIONS.map((option) => (
              <ToggleGroupItem key={option.value} value={option.value} className="sm:min-w-16">
                {t(`format.${option.value}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
      />
    </fieldset>
  );
};
