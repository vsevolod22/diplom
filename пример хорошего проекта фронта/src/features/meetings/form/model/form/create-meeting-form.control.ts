import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type UseFormProps, type UseFormReturn } from 'react-hook-form';
import { z } from 'zod/v4';
import { meetingStatusSchema } from '../types/schema';

/** Поле файла используется только в upload-сценарии и не входит в transport DTO. */
export const meetingFileSchema = z.custom<File | null>((value) => value === null || value instanceof File);

/**
 * UI-граница формы встречи.
 * Отдельно от transport DTO хранит расщепленные поля даты/времени и файл upload-сценария.
 */
export const meetingFormSchema = z.object({
  title: z.string().trim().min(1, 'validation.title_required'),
  projectId: z.string().uuid('validation.project_required'),
  projectTitle: z.string().trim(),
  startDate: z.date(),
  startTime: z.string().trim().min(1, 'validation.time_required'),
  tags: z.array(z.string()),
  status: meetingStatusSchema,
  file: meetingFileSchema,
});

export type MeetingFormValues = z.infer<typeof meetingFormSchema>;
export type CreateMeetingFormValues = MeetingFormValues;

export type MeetingFormController = UseFormReturn<MeetingFormValues>;

/**
 * Стартовые значения формы встречи.
 * Все поля инициализируются явно, чтобы избежать `undefined` в RHF.
 */
export const createMeetingDefaultValues = (): MeetingFormValues => ({
  title: '',
  projectId: '',
  projectTitle: '',
  startDate: new Date(),
  startTime: '',
  tags: [],
  status: 'active',
  file: null,
});

export interface UseMeetingFormOptions {
  /** Частичное переопределение `defaultValues`. */
  defaultValues?: Partial<MeetingFormValues>;
  /** Режим валидации RHF. */
  mode?: UseFormProps<MeetingFormValues>['mode'];
  /** Внешне управляемые значения формы (опционально). */
  values?: UseFormProps<MeetingFormValues>['values'];
}

/**
 * Единая фабрика RHF-формы встречи.
 */
export const useMeetingForm = (options: UseMeetingFormOptions = {}): MeetingFormController => {
  const { defaultValues, mode, values } = options;

  return useForm<MeetingFormValues>({
    resolver: zodResolver(meetingFormSchema),
    defaultValues: {
      ...createMeetingDefaultValues(),
      ...defaultValues,
    },
    values,
    mode: mode ?? 'onBlur',
    reValidateMode: 'onBlur',
  });
};
