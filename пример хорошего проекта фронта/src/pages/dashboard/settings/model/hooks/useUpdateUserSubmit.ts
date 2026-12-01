import { toast } from 'sonner';
import type { UseFormClearErrors, UseFormHandleSubmit, UseFormReset, UseFormSetError } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { CurrentUser } from '@/features/auth';
import { mapUserToFormValues, type UpdateUserFormValues } from '../form/settings-form';
import { useSettingsUpdateUserMutation } from '../api/mutations';
import { applyUpdateUserSubmitError } from '../utils/update-user-submit-error';

type UseUpdateUserSubmitParams = {
  clearErrors: UseFormClearErrors<UpdateUserFormValues>;
  handleSubmit: UseFormHandleSubmit<UpdateUserFormValues>;
  reset: UseFormReset<UpdateUserFormValues>;
  setError: UseFormSetError<UpdateUserFormValues>;
  userData: Pick<CurrentUser, 'lang' | 'is_meeting_notif' | 'is_summary_notif'>;
};

/**
 * Инкапсулирует submit-поток формы настроек профиля: сохранение, toast и перенос server errors в RHF.
 */
export const useUpdateUserSubmit = ({
  clearErrors,
  handleSubmit,
  reset,
  setError,
  userData,
}: UseUpdateUserSubmitParams) => {
  const { t } = useTranslation('settings');
  const { updateUser, isPending } = useSettingsUpdateUserMutation();

  const handleSave = handleSubmit(async (values) => {
    clearErrors();

    try {
      const updatedUser = await updateUser({
        userData,
        values,
      });
      reset(mapUserToFormValues(updatedUser));
      toast.success(t('messages.settings_saved'));
    } catch (error) {
      applyUpdateUserSubmitError(error, setError);
    }
  });

  return {
    handleSave,
    isPending,
  };
};
