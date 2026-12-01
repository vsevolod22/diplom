import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type UseFormReturn } from 'react-hook-form';
import { z } from 'zod/v4';

import type { ShareAction, ShareMeetingDialogDefaultValues } from '../types/types';

// Допустимые значения полей выбора в форме.
const shareMeetingDialogFileTypeSchema = z.enum(['transcript', 'summary', 'todo', 'all']);
const shareMeetingDialogFormatSchema = z.enum(['txt', 'pdf', 'docx', 'markdown']);

// Поле email для ветки отправки по почте.
const shareMeetingDialogEmailSchema = z
  .string()
  .trim()
  .min(1, 'validation.required_email')
  .pipe(z.email('validation.invalid_email'));

const shareMeetingDialogCommonFieldsSchema = z.object({
  fileType: shareMeetingDialogFileTypeSchema,
  format: shareMeetingDialogFormatSchema,
});

// Единая схема формы с разделением веток по типу действия.
export const shareMeetingDialogFormSchema = z.discriminatedUnion('action', [
  shareMeetingDialogCommonFieldsSchema.extend({
    action: z.literal('email'),
    email: shareMeetingDialogEmailSchema,
  }),
  shareMeetingDialogCommonFieldsSchema.extend({
    action: z.literal('download'),
    email: z.string(),
  }),
]);

export type ShareMeetingDialogFormValues = z.input<typeof shareMeetingDialogFormSchema>;
export type ShareMeetingDialogSubmitValues = z.output<typeof shareMeetingDialogFormSchema>;

// Базовые значения формы диалога.
export const shareMeetingDialogDefaultValues: ShareMeetingDialogFormValues = {
  action: 'email',
  fileType: 'transcript',
  format: 'txt',
  email: '',
};

// Собирает начальные значения формы с подмешиванием переопределений.
export const createShareMeetingDialogFormValues = (
  defaultValues?: ShareMeetingDialogDefaultValues,
): ShareMeetingDialogFormValues => ({
  action: defaultValues?.action ?? shareMeetingDialogDefaultValues.action,
  fileType: defaultValues?.fileType ?? shareMeetingDialogDefaultValues.fileType,
  format: defaultValues?.format ?? shareMeetingDialogDefaultValues.format,
  email: defaultValues?.email ?? shareMeetingDialogDefaultValues.email,
});

/**
 * Создает RHF-форму диалога шеринга и возвращает типизированный form API.
 * @param defaultValues Начальные значения полей диалога.
 */
export const useShareMeetingDialogForm = (
  defaultValues?: ShareMeetingDialogDefaultValues,
): UseFormReturn<ShareMeetingDialogFormValues, undefined, ShareMeetingDialogSubmitValues> =>
  useForm<ShareMeetingDialogFormValues, undefined, ShareMeetingDialogSubmitValues>({
    resolver: zodResolver(shareMeetingDialogFormSchema),
    defaultValues: createShareMeetingDialogFormValues(defaultValues),
    mode: 'onSubmit',
    reValidateMode: 'onBlur',
  });

// Предикат ветки отправки email.
export const isShareMeetingDialogEmailAction = (action: ShareAction | undefined): action is 'email' =>
  action === 'email';

// Вычисляет доступность кнопки отправки.
export const isShareMeetingDialogSubmitDisabled = ({
  action,
  email,
  isBusy,
}: {
  action: ShareAction | undefined;
  email: string | undefined;
  isBusy: boolean;
}): boolean => (isShareMeetingDialogEmailAction(action) && !email?.trim()) || isBusy;

// Возвращает ключ подписи кнопки по текущему действию.
export const resolveShareMeetingDialogSubmitLabelKey = (
  action: ShareAction | undefined,
): 'submit' | 'action.download' => (isShareMeetingDialogEmailAction(action) ? 'submit' : 'action.download');
