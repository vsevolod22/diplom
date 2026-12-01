import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { passwordResetCodeVerifyRequestDTOSchema } from '@/shared/api/kubb';
import { z } from 'zod/v4';
import { AUTH_FORM_OPTIONS } from '../constants/auth-form-options';
import { VERIFY_CODE_LENGTH } from '../constants/verify-code';
import { VALIDATION_MESSAGES } from '../constants/validation-messages';

const verifyCodeTransportFieldsSchema = passwordResetCodeVerifyRequestDTOSchema.pick({
  code: true,
});

export const verifyCodeFormSchema = z.object({
  code: z
    .string()
    .length(VERIFY_CODE_LENGTH, VALIDATION_MESSAGES.code_must_be_6_digits)
    .regex(/^\d+$/, VALIDATION_MESSAGES.code_must_be_6_digits)
    .refine((value) => verifyCodeTransportFieldsSchema.shape.code.safeParse(Number(value)).success, {
      message: VALIDATION_MESSAGES.code_must_be_6_digits,
    }),
});

export type VerifyCodeFormValues = z.infer<typeof verifyCodeFormSchema>;

export const defaultVerifyCodeValues: VerifyCodeFormValues = {
  code: '',
};

export const useVerifyCodeForm = () => {
  return useForm<VerifyCodeFormValues>({
    resolver: zodResolver(verifyCodeFormSchema),
    defaultValues: defaultVerifyCodeValues,
    ...AUTH_FORM_OPTIONS,
  });
};
