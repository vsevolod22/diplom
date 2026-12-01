import {
  Button,
  Calendar,
  FormError,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  TimePicker,
} from '@/shared/ui';
import { cn, translateFormErrorMessage } from '@/shared/utils';
import { Calendar as CalendarIcon, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Controller, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import type { MeetingFormValues } from '../../model/form/create-meeting-form.control';
import type { MeetingProjectOption } from '../../model/types/meeting-project-option';

export interface MeetingBasicInfoProps {
  /** Контроллер RHF для полей, управляемых через Controller. */
  control: Control<MeetingFormValues>;
  /** Регистратор RHF для простых полей. */
  register: UseFormRegister<MeetingFormValues>;
  /** Ошибки валидации RHF. */
  errors: FieldErrors<MeetingFormValues>;
  /** Список проектов для выбора. */
  projects: MeetingProjectOption[];
  /** Индикатор загрузки списка проектов. */
  isProjectsLoading?: boolean;
  /** Колбек после выбора проекта. */
  onProjectSelect?: (project: MeetingProjectOption | undefined) => void;
  /** Открытие диалога создания проекта. */
  onCreateProject?: () => void;
  /** Режим только чтение. */
  readOnly?: boolean;
  /** Показывать ли поле проекта. */
  showProjectField?: boolean;
}

/**
 * Секция базовой информации о встрече:
 * название, дата/время и проект.
 */
export const MeetingBasicInfo = ({
  control,
  register,
  errors,
  projects,
  isProjectsLoading = false,
  onProjectSelect,
  onCreateProject,
  readOnly = false,
  showProjectField = true,
}: MeetingBasicInfoProps) => {
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const { t, i18n } = useTranslation('meetings');
  const locale = i18n.language?.startsWith('ru') ? 'ru-RU' : 'en-US';

  const translateError = (message: unknown) => translateFormErrorMessage(message, t);
  const isReadOnly = Boolean(readOnly);

  useEffect(() => {
    if (isReadOnly) {
      setIsCalendarOpen(false);
    }
  }, [isReadOnly]);

  return (
    <div className="flex flex-col gap-5">
      <Input
        title={t('form.title_label')}
        placeholder={t('form.title_placeholder')}
        error={translateError(errors.title?.message)}
        readOnly={isReadOnly}
        disabled={isReadOnly}
        {...register('title')}
      />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <div className="font-medium text-sm text-text-tertiary leading-5">{t('form.date_label')}</div>
          <Controller
            control={control}
            name="startDate"
            render={({ field }) => (
              <Popover
                open={isReadOnly ? false : isCalendarOpen}
                onOpenChange={(nextOpen) => !isReadOnly && setIsCalendarOpen(nextOpen)}
              >
                <PopoverTrigger asChild>
                  <button
                    className={cn(
                      'flex h-16 w-full items-center gap-3 rounded-xl border border-fill-quaternary p-4 text-left outline-none hover:bg-hover-primary',
                      isReadOnly && 'cursor-not-allowed border-fill-tertiary',
                    )}
                    type="button"
                    disabled={isReadOnly}
                  >
                    <CalendarIcon
                      className={cn('size-6 text-foreground', isReadOnly && 'text-text-secondary')}
                    />
                    <div className="flex flex-1 flex-col">
                      <div
                        className={cn(
                          'font-medium text-text-secondary text-xs leading-4',
                          isReadOnly && 'text-text-secondary',
                        )}
                      >
                        {t('form.date_label')}
                      </div>
                      <div
                        className={cn(
                          'font-medium text-sm text-text-tertiary leading-5',
                          isReadOnly && 'text-text-secondary',
                        )}
                      >
                        {field.value
                          ? field.value.toLocaleDateString(locale, {
                              day: '2-digit',
                              month: 'long',
                              year: 'numeric',
                            })
                          : t('form.date_placeholder')}
                      </div>
                    </div>
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto border-none p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={field.value}
                    onSelect={(date) => {
                      field.onChange(date);
                      field.onBlur();
                      setIsCalendarOpen(false);
                    }}
                  />
                </PopoverContent>
              </Popover>
            )}
          />
          <FormError message={translateError(errors.startDate?.message)} />
        </div>
        <div className="flex flex-col gap-2">
          <div className="font-medium text-sm text-text-tertiary leading-5">{t('form.time_label')}</div>
          <Controller
            control={control}
            name="startTime"
            render={({ field }) => (
              <TimePicker
                value={field.value}
                onChange={(value) => {
                  field.onChange(value);
                  field.onBlur();
                }}
                placeholder={t('form.time_placeholder')}
                disabled={isReadOnly}
              />
            )}
          />
          <FormError message={translateError(errors.startTime?.message)} />
        </div>
      </div>

      {showProjectField ? (
        <div className="flex flex-col gap-2">
          <div className="font-medium text-sm text-text-tertiary leading-5">{t('form.project_label')}</div>
          <Controller
            control={control}
            name="projectId"
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(value) => {
                  field.onChange(value);
                  field.onBlur();
                  onProjectSelect?.(projects.find((project) => project.id === value));
                }}
                disabled={isProjectsLoading || isReadOnly}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      isProjectsLoading ? t('global:common.loading') : t('form.project_placeholder')
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((project) => (
                    <SelectItem key={project.id} value={project.id}>
                      {project.title ?? project.id}
                    </SelectItem>
                  ))}
                  {onCreateProject ? (
                    <Button
                      variant="ghost"
                      onClick={(event) => {
                        event.preventDefault();

                        if (!isReadOnly) {
                          onCreateProject();
                        }
                      }}
                      disabled={isReadOnly}
                      className="h-10 w-full justify-start border-2 border-transparent hover:border-border"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{t('form.create_project')}</span>
                    </Button>
                  ) : null}
                </SelectContent>
              </Select>
            )}
          />
          <FormError message={translateError(errors.projectId?.message)} />
        </div>
      ) : null}
    </div>
  );
};
