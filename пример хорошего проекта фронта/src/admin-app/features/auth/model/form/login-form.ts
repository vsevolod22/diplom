import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { bodyAuthenticationLoginAccessTokenApiV1AuthLoginAccessTokenSchema } from '@/shared/api/kubb';
import { z } from 'zod/v4';
import { AUTH_FORM_OPTIONS } from '../constants/auth-form-options';
import { authPasswordSchema } from '../constants/password.schema';
import { VALIDATION_MESSAGES } from '../constants/validation-messages';

const loginTransportFieldsSchema = bodyAuthenticationLoginAccessTokenApiV1AuthLoginAccessTokenSchema.pick({
  email: true,
});

export const adminLoginFormSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, VALIDATION_MESSAGES.required)
    .pipe(z.string().email(VALIDATION_MESSAGES.invalid_email))
    .pipe(loginTransportFieldsSchema.shape.email),
  password: authPasswordSchema,
});

export type AdminLoginFormValues = z.infer<typeof adminLoginFormSchema>;

const defaultValues: AdminLoginFormValues = {
  email: '',
  password: '',
};

export const useAdminLoginForm = () => {
  return useForm<AdminLoginFormValues>({
    resolver: zodResolver(adminLoginFormSchema),
    defaultValues,
    ...AUTH_FORM_OPTIONS,
  });
};
