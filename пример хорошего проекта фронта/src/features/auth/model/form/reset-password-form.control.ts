import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod/v4';
import { VALIDATION_MESSAGES } from '../constants/validation-messages';
import { AUTH_FORM_OPTIONS } from '../constants/auth-form-options';
import { authPasswordSchema, authPasswordConfirmationSchema } from '../constants/password.schema';

export const resetPasswordFormSchema = z.object({
  newPassword: authPasswordSchema,
  confirmPassword: authPasswordConfirmationSchema,
}).refine((data) => data.newPassword === data.confirmPassword, {
  message: VALIDATION_MESSAGES.passwords_must_match,
  path: ['confirmPassword'],
});

export type ResetPasswordFormValues = z.infer<typeof resetPasswordFormSchema>;

export const defaultResetPasswordValues: ResetPasswordFormValues = {
  newPassword: '',
  confirmPassword: '',
};

export const useResetPasswordForm = () => {
  return useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: defaultResetPasswordValues,
    ...AUTH_FORM_OPTIONS,
  });
};
