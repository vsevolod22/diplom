import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type UseFormProps } from 'react-hook-form';
import { z } from 'zod/v4';

import { allRolesSchema } from '@/shared/api/kubb';

const companyMemberRoleSchema = allRolesSchema;

// Описывает boundary формы участника компании.
export const companyMemberFormSchema = z.object({
  full_name: z.string().trim().min(1, 'validation.full_name'),
  email: z.email('validation.corporate_email'),
  spec: z.string().trim().min(1, 'validation.position'),
  role: companyMemberRoleSchema,
});

// Тип значений формы участника компании.
export type CompanyMemberFormValues = z.infer<typeof companyMemberFormSchema>;
export type CompanyMemberFormRole = CompanyMemberFormValues['role'];

export const companyMemberDefaultRole: CompanyMemberFormRole = 'user';

// Хранит пустые значения формы по умолчанию.
export const companyMemberFormDefaultValues: CompanyMemberFormValues = {
  full_name: '',
  email: '',
  spec: '',
  role: companyMemberDefaultRole,
};

// Хранит варианты ролей для формы участника.
export const companyMemberRoleOptions = companyMemberRoleSchema.options;

interface UseCompanyMemberFormOptions {
  defaultValues?: CompanyMemberFormValues;
  mode?: UseFormProps<CompanyMemberFormValues>['mode'];
  values?: UseFormProps<CompanyMemberFormValues>['values'];
}

/**
 * Создаёт RHF boundary формы участника компании.
 * @param options Параметры формы: начальные значения и режим валидации.
 * @returns Объект `react-hook-form`; submit orchestration остаётся у caller-а.
 */
export const useCompanyMemberForm = (options: UseCompanyMemberFormOptions = {}) => {
  const { defaultValues, mode, values } = options;

  return useForm<CompanyMemberFormValues>({
    resolver: zodResolver(companyMemberFormSchema),
    defaultValues: defaultValues ?? companyMemberFormDefaultValues,
    values,
    mode: mode ?? 'onSubmit',
    reValidateMode: 'onBlur',
  });
};
