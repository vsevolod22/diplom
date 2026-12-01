import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { adminAppCompanyModalFormSchema, type AdminAppCompanyModalFormValues } from './schema';

export const adminCompanyProfileFormDefaultValues: AdminAppCompanyModalFormValues = {
  title: '',
  desc: '',
};

export const createAdminCompanyProfileFormValues = (
  company: { title: string; desc: string | null | undefined } | null,
): AdminAppCompanyModalFormValues => {
  if (!company) {
    return adminCompanyProfileFormDefaultValues;
  }

  return {
    title: company.title,
    desc: company.desc ?? '',
  };
};

export const useAdminCompanyProfileForm = () => {
  return useForm<AdminAppCompanyModalFormValues>({
    resolver: zodResolver(adminAppCompanyModalFormSchema),
    defaultValues: adminCompanyProfileFormDefaultValues,
    mode: 'onSubmit',
    reValidateMode: 'onBlur',
  });
};
