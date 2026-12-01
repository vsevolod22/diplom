import { z } from 'zod/v4';
import { VALIDATION_MESSAGES } from './validation-messages';

const authPasswordRulesSchema = z
  .string()
  .min(8, VALIDATION_MESSAGES.password_min_length)
  .max(40, VALIDATION_MESSAGES.password_max_length)
  .regex(/\d/, VALIDATION_MESSAGES.password_must_contain_number)
  .regex(/[A-Z]/, VALIDATION_MESSAGES.password_must_contain_uppercase)
  .regex(/[a-z]/, VALIDATION_MESSAGES.password_must_contain_lowercase)
  .regex(/[^A-Za-z0-9]/, VALIDATION_MESSAGES.password_must_contain_special);

export const authPasswordSchema = z
  .string()
  .min(1, VALIDATION_MESSAGES.required)
  .pipe(authPasswordRulesSchema);

export const authPasswordConfirmationSchema = z.string().min(1, VALIDATION_MESSAGES.required);
