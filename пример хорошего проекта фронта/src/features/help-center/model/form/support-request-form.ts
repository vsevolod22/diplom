import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod/v4';

import { bodyTicketCreateTicketApiV1TicketSchema } from '@/shared/api/kubb';

import {
  SUPPORT_REQUEST_ATTACHMENT_SIZE_BYTES,
  SUPPORT_REQUEST_FILE_ERROR_MESSAGE_KEYS,
} from '../constants/support-request';

export {
  SUPPORT_REQUEST_ATTACHMENT_SIZE_BYTES,
  SUPPORT_REQUEST_ATTACHMENT_SIZE_MB,
} from '../constants/support-request';

/**
 * Generated transport schema for ticket create payload.
 */
export const supportRequestTransportSchema = bodyTicketCreateTicketApiV1TicketSchema;

// Подсхема хранит только поля, которые редактируются в форме поддержки.
const supportRequestTransportFieldsSchema = supportRequestTransportSchema.pick({
  tema: true,
  content: true,
});

// Вложение должно быть реальным File и укладываться в лимит размера.
const supportRequestFileSchema = z
  .custom<File>(
    (value) => value instanceof File,
    SUPPORT_REQUEST_FILE_ERROR_MESSAGE_KEYS.invalid,
  )
  .refine((file) => file.size <= SUPPORT_REQUEST_ATTACHMENT_SIZE_BYTES, {
    message: SUPPORT_REQUEST_FILE_ERROR_MESSAGE_KEYS.tooLarge,
  });

const supportRequestFilesSchema = z.array(supportRequestFileSchema);

/**
 * Boundary формы обращения в поддержку.
 */
export const supportRequestFormSchema = supportRequestTransportFieldsSchema.extend({
  // Тема приходит из UI и нормализуется перед проверкой transport schema.
  tema: z.string().trim().min(1, 'validation.topic_required').pipe(supportRequestTransportFieldsSchema.shape.tema),
  // Текст обращения проходит trim и проверку на пустое значение.
  content: z
    .string()
    .trim()
    .min(1, 'validation.content_required')
    .pipe(supportRequestTransportFieldsSchema.shape.content),
  // Список вложений хранится как массив файлов.
  files: supportRequestFilesSchema,
});

/**
 * Тип значений формы, которые редактирует RHF.
 */
export type SupportRequestFormValues = z.infer<typeof supportRequestFormSchema>;

/**
 * Пустое состояние формы поддержки.
 */
export const defaultSupportRequestFormValues: SupportRequestFormValues = {
  tema: '',
  content: '',
  files: [],
};

/**
 * Создаёт RHF boundary формы обращения в поддержку.
 */
export const useSupportRequestForm = () => {
  return useForm<SupportRequestFormValues>({
    resolver: zodResolver(supportRequestFormSchema),
    defaultValues: defaultSupportRequestFormValues,
    mode: 'onSubmit',
    reValidateMode: 'onBlur',
  });
};
