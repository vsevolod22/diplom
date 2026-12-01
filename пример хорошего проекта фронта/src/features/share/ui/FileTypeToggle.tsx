import { Controller, useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { ToggleGroup, ToggleGroupItem } from '@/shared/ui';

import { FILE_TYPE_OPTIONS } from '../model/constants/constants';
import type { ShareMeetingDialogFormValues } from '../model/form/share-meeting-dialog-form';

// Поле выбора типа экспортируемого содержимого.
export const FileTypeToggle = () => {
  const { t } = useTranslation('share');
  const { control } = useFormContext<ShareMeetingDialogFormValues>();

  return (
    <fieldset className="space-y-4">
      <legend className="font-medium text-base text-text-tertiary leading-6">{t('fileType.label')}</legend>
      <Controller
        control={control}
        name="fileType"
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
            {FILE_TYPE_OPTIONS.map((option) => (
              <ToggleGroupItem key={option.value} value={option.value} className="px-3 py-3">
                {t(`fileType.${option.value}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
      />
    </fieldset>
  );
};
