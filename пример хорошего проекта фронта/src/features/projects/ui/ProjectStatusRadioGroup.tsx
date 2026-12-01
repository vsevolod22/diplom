import { Label, RadioGroup, RadioGroupItem } from '@/shared/ui';
import { Controller } from 'react-hook-form';
import type { Control, FieldValues, Path } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { ProjectStatus } from '../model/types';
export type { ProjectStatus } from '../model/types';

interface ProjectStatusOption {
  value: ProjectStatus;
  label: string;
  id: ProjectStatus;
}

interface ProjectStatusRadioGroupProps<T extends FieldValues> {
  control: Control<T>;
  name: Path<T>;
  disabled?: boolean;
}

/**
 * Рендерит radio-группу со статусами проекта для формы редактирования.
 * @param control Стандартные пропсы `react-hook-form` и флаг `disabled` управляют привязкой поля. Возвращает JSX списка статусов.
 */
export const ProjectStatusRadioGroup = <T extends FieldValues>({
  control,
  name,
  disabled = false,
}: ProjectStatusRadioGroupProps<T>) => {
  const { t } = useTranslation('project');
  const statusOptions: ProjectStatusOption[] = [
    { value: 'active', label: t('form.status_options.active'), id: 'active' },
    { value: 'frozen', label: t('form.status_options.frozen'), id: 'frozen' },
    { value: 'archive', label: t('form.status_options.archive'), id: 'archive' },
  ];

  return (
    <div className="flex flex-col items-start justify-start gap-3 self-stretch">
      <div className="self-stretch font-inter font-semibold text-base text-text-tertiary">
        {t('form.fields.status')}
      </div>
      <Controller
        name={name}
        control={control}
        render={({ field }) => (
          <RadioGroup value={field.value} onValueChange={field.onChange} disabled={disabled}>
            <div className="flex flex-wrap items-start justify-start gap-6">
              {statusOptions.map((option) => (
                <div key={option.value} className="flex items-center justify-start gap-3">
                  <RadioGroupItem value={option.value} id={option.id} disabled={disabled} />
                  <Label
                    htmlFor={option.id}
                    className="font-inter font-medium text-sm text-text-tertiary leading-5"
                  >
                    {option.label}
                  </Label>
                </div>
              ))}
            </div>
          </RadioGroup>
        )}
      />
    </div>
  );
};
