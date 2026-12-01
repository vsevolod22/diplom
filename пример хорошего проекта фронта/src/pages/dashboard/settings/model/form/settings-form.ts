import { useProfileUser } from '@/shared/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { SETTINGS_VALIDATION_MESSAGES } from '../constants/settings-validation';

const UpdateUserFormSchema = z.object({
  userName: z
    .string()
    .min(1, SETTINGS_VALIDATION_MESSAGES.required)
    .regex(/^[\p{L}\s]+$/u, SETTINGS_VALIDATION_MESSAGES.invalid_characters),
  userEmail: z.email(SETTINGS_VALIDATION_MESSAGES.invalid_email),
});

export type UpdateUserFormValues = z.infer<typeof UpdateUserFormSchema>;

export const defaultUpdateUserFormValues: UpdateUserFormValues = {
  userName: '',
  userEmail: '',
};

export const mapUserToFormValues = (user: {
  full_name?: string | null;
  email?: string | null;
}): UpdateUserFormValues => ({
  userName: user.full_name || '',
  userEmail: user.email || '',
});

/**
 * Хук для управления формой обновления данных пользователя.
 * Асинхронно загружает данные из useProfileUser и заполняет форму.
 */
export const useUpdateUserForm = () => {
  const { userData } = useProfileUser();

  return useForm<UpdateUserFormValues>({
    defaultValues: defaultUpdateUserFormValues,
    values: mapUserToFormValues(userData),
    mode: 'onSubmit',
    reValidateMode: 'onBlur',
    resetOptions: {
      keepDirtyValues: true,
    },
    resolver: zodResolver(UpdateUserFormSchema),
  });
};
