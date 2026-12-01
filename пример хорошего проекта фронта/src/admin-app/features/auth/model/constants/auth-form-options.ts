import type { UseFormProps } from 'react-hook-form';

export const AUTH_FORM_OPTIONS = {
  mode: 'onChange',
  reValidateMode: 'onBlur',
} satisfies Pick<UseFormProps, 'mode' | 'reValidateMode'>;
