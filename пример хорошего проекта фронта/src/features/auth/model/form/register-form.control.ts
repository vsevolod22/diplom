import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { userRegisterDTOSchema } from '@/shared/api/kubb';
import { z } from 'zod/v4';
import { VALIDATION_MESSAGES } from '../constants/validation-messages';
import { AUTH_FORM_OPTIONS } from '../constants/auth-form-options';
import {
  authPasswordConfirmationSchema,
  authPasswordSchema,
} from '../constants/password.schema';

const registerTransportFieldsSchema = userRegisterDTOSchema.pick({
  email: true,
});

export const registerFormSchema = z.object({
  fullName: z.string().min(1, VALIDATION_MESSAGES.required),
  email: z.email(VALIDATION_MESSAGES.invalid_email)
    .min(1, VALIDATION_MESSAGES.required)
    .pipe(registerTransportFieldsSchema.shape.email),
  password: authPasswordSchema,
  confirmPassword: authPasswordConfirmationSchema,
  acceptTerms: z.boolean().refine((val) => val === true, VALIDATION_MESSAGES.must_accept_terms),
}).refine((data) => data.password === data.confirmPassword, {
  message: VALIDATION_MESSAGES.passwords_must_match,
  path: ['confirmPassword'],
});

export type RegisterFormValues = z.infer<typeof registerFormSchema>;

export const defaultRegisterValues: RegisterFormValues = {
  fullName: '',
  email: '',
  password: '',
  confirmPassword: '',
  acceptTerms: false,
};

export const useRegisterForm = () => {
  return useForm<RegisterFormValues>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: defaultRegisterValues,
    ...AUTH_FORM_OPTIONS,
  });
};
