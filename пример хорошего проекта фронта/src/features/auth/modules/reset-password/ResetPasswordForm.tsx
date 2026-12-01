import { translateFormErrorMessage } from '@/shared/utils';
import { Button, FormError, Label } from '@/shared/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { PasswordResetCodeRequestDTO } from '@/shared/api/kubb/types';
import { AUTH_ROUTES } from '../../model/constants/auth-routes';
import { useResetPassword } from '../../model/api/password-recovery/use-reset-password';
import { useResetPasswordForm, type ResetPasswordFormValues } from '../../model/form/reset-password-form.control';
import { usePasswordRecoveryStore } from '../../model/store/passwordRecoveryStore';
import { AuthFormShell } from '../../ui/AuthFormShell/AuthFormShell';
import { AuthNavLink } from '../../ui/AuthNavLink/AuthNavLink';
import { AuthStepHeader } from '../../ui/AuthStepHeader/AuthStepHeader';
import { PasswordInput } from '../../ui/PasswordInput/PasswordInput';
import { PasswordValidatorWatcher } from '../../ui/PasswordValidator/PasswordValidatorWatcher';

/**
 * Позволяет задать новый пароль после подтверждения кода восстановления.
 * @returns JSX формы смены пароля с валидацией и переходом к авторизации после успеха.
 */
export const ResetPasswordForm = () => {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();
  const [passwordFocused, setPasswordFocused] = useState(false);

  const { resetPassword, isPending, isSuccess, isError, errorMessage } = useResetPassword();
  const { register, control, handleSubmit, reset, formState } = useResetPasswordForm();
  const { errors, isValid } = formState;

  const email = usePasswordRecoveryStore((state) => state.email);
  const token = usePasswordRecoveryStore((state) => state.token);
  const clearData = usePasswordRecoveryStore((state) => state.clearData);
  const translateError = (message: unknown) => translateFormErrorMessage(message, t);

  // После успешной смены очищает шаг восстановления и возвращает на вход.
  useEffect(() => {
    if (isSuccess) {
      reset();
      clearData();
      navigate(AUTH_ROUTES.login);
    }
  }, [isSuccess, navigate, clearData, reset]);

  // Отправляет новый пароль только если удалось собрать полный payload.
  const onSubmit = (data: ResetPasswordFormValues) => {
    if (!email || !token) {
      return;
    }
    const payload: PasswordResetCodeRequestDTO = {
      email,
      new_password: data.newPassword,
    };
    resetPassword(token, payload);
  };

  return (
    <AuthFormShell
      maxWidth="lg"
      headerSlot={<AuthStepHeader title={t('reset_password.title')} onBack={() => navigate(AUTH_ROUTES.verifyCode)} />}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex w-full flex-col gap-6">
        <div className="flex w-full flex-col gap-6">
          <div className="flex w-full flex-col gap-5">
            <div className="flex w-full flex-col gap-3">
              <Label className="flex-1">{t('reset_password.password_label')}</Label>
              <div className="relative flex w-full items-center">
                <PasswordValidatorWatcher control={control} name="newPassword" isVisible={passwordFocused} />
                <PasswordInput
                  {...register('newPassword')}
                  onFocus={() => setPasswordFocused(true)}
                  onBlur={() => setPasswordFocused(false)}
                  placeholder={t('reset_password.password_placeholder')}
                  className="text-text-secondary placeholder:text-text-secondary"
                />
              </div>
              <FormError message={translateError(errors.newPassword?.message)} />
            </div>

            <div className="flex w-full flex-col gap-3">
              <Label className="py-0.5">{t('reset_password.confirm_password_label')}</Label>
              <PasswordInput
                {...register('confirmPassword')}
                placeholder={t('reset_password.confirm_password_placeholder')}
                className="text-text-secondary placeholder:text-text-secondary"
              />
              <FormError message={translateError(errors.confirmPassword?.message)} />
            </div>
          </div>

          {isError && errorMessage && <p className="text-center font-inter text-danger text-sm">{errorMessage}</p>}

          <div className="flex w-full flex-col items-center gap-5">
            <Button type="submit" variant="primary" size="lg" className="w-full text-base" disabled={!isValid || isPending}>
              {isPending ? t('reset_password.submitting') : t('reset_password.submit')}
            </Button>

            <AuthNavLink text={t('login.no_account')} linkText={t('login.sign_up')} onClick={() => navigate(AUTH_ROUTES.register)} />
          </div>
        </div>
      </form>
    </AuthFormShell>
  );
};
