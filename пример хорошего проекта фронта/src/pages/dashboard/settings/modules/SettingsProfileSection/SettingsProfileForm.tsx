import { useProfileUser } from '@/shared/hooks';
import { FormError, Input } from '@/shared/ui';
import { getFormRootErrorMessage, translateFormErrorMessage } from '@/shared/utils';
import { useFormState } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useUpdateUserForm } from '../../model/form/settings-form';
import { useUpdateUserSubmit } from '../../model/hooks/useUpdateUserSubmit';
import { AvatarUpload } from '../../ui/AvatarUpload';
import { EditableInputField } from '../../ui/EditableInputField';

/**
 * Хранит RHF-boundary секции профиля и связывает форму с submit-потоком настроек.
 */
export const SettingsProfileForm = () => {
  const { t } = useTranslation('settings');
  const { userData } = useProfileUser();
  const { control, register, reset, resetField, handleSubmit, clearErrors, setError } = useUpdateUserForm();
  const { dirtyFields, errors } = useFormState({ control });

  const { handleSave, isPending } = useUpdateUserSubmit({
    clearErrors,
    handleSubmit,
    reset,
    setError,
    userData,
  });

  const translateError = (message: unknown) => translateFormErrorMessage(message, t);
  const rootErrorMessage = translateFormErrorMessage(getFormRootErrorMessage(errors.root), t);

  return (
    <div className="flex flex-col gap-8 lg:gap-8">
      <AvatarUpload />
      <EditableInputField
        type="text"
        title={t('sections.profile.name_label')}
        placeholder={t('sections.profile.name_placeholder')}
        error={translateError(errors.userName?.message)}
        fieldName="userName"
        registration={register('userName')}
        isDirty={Boolean(dirtyFields.userName)}
        isPending={isPending}
        disabled={isPending}
        onSave={() => void handleSave()}
        onReset={resetField}
      />
      <EditableInputField
        type="email"
        title={t('sections.profile.email_label')}
        placeholder={t('sections.profile.email_placeholder')}
        error={translateError(errors.userEmail?.message)}
        fieldName="userEmail"
        registration={register('userEmail')}
        isDirty={Boolean(dirtyFields.userEmail)}
        isPending={isPending}
        disabled={isPending}
        onSave={() => void handleSave()}
        onReset={resetField}
      />
      <Input
        type="text"
        title={t('sections.profile.specialization_label')}
        placeholder={t('sections.profile.specialization_placeholder')}
        value={userData.spec ?? ''}
        readOnly
        disabled
      />
      <FormError message={rootErrorMessage} />
    </div>
  );
};
