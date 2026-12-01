import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { emailDTOSchema } from '@/shared/api/kubb';
import { z } from 'zod/v4';
import { VALIDATION_MESSAGES } from '../constants/validation-messages';
import { AUTH_FORM_OPTIONS } from '../constants/auth-form-options';

const forgotPasswordTransportFieldsSchema = emailDTOSchema.pick({
  email: true,
});

export const forgotPasswordFormSchema = z.object({
  email: z
    .email(VALIDATION_MESSAGES.invalid_email)
    .min(1, VALIDATION_MESSAGES.required)
    .pipe(forgotPasswordTransportFieldsSchema.shape.email),
});

export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordFormSchema>;

export const defaultForgotPasswordValues: ForgotPasswordFormValues = {
  email: '',
};

export const useForgotPasswordForm = () => {
  return useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordFormSchema),
    defaultValues: defaultForgotPasswordValues,
    ...AUTH_FORM_OPTIONS,
  });
};
