import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { bodyAuthenticationLoginAccessTokenApiV1AuthLoginAccessTokenSchema } from '@/shared/api/kubb';
import { z } from 'zod/v4';
import { VALIDATION_MESSAGES } from '../constants/validation-messages';
import { AUTH_FORM_OPTIONS } from '../constants/auth-form-options';
import { authPasswordSchema } from '../constants/password.schema';

const loginTransportFieldsSchema = bodyAuthenticationLoginAccessTokenApiV1AuthLoginAccessTokenSchema.pick({
  email: true,
});

export const loginFormSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, VALIDATION_MESSAGES.required)
    .pipe(z.string().email(VALIDATION_MESSAGES.invalid_email))
    .pipe(loginTransportFieldsSchema.shape.email),
  password: authPasswordSchema,
});

export type LoginFormValues = z.infer<typeof loginFormSchema>;

export const defaultLoginValues: LoginFormValues = {
  email: '',
  password: '',
};

export const useLoginForm = () => {
  return useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: defaultLoginValues,
    ...AUTH_FORM_OPTIONS,
  });
};
