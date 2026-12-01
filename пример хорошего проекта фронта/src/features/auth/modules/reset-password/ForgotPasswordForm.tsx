import { translateFormErrorMessage } from '@/shared/utils';
import { Button, FormError, Input, Label } from '@/shared/ui';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { AUTH_ROUTES } from '../../model/constants/auth-routes';
import { usePasswordRecovery } from '../../model/api/password-recovery/use-password-recovery';
import { useForgotPasswordForm, type ForgotPasswordFormValues } from '../../model/form/forgot-password-form.control';
import { usePasswordRecoveryStore } from '../../model/store/passwordRecoveryStore';
import { AuthFormShell } from '../../ui/AuthFormShell/AuthFormShell';
import { AuthNavLink } from '../../ui/AuthNavLink/AuthNavLink';
import { AuthStepHeader } from '../../ui/AuthStepHeader/AuthStepHeader';

/**
 * Запрашивает email для отправки кода восстановления пароля.
 * @returns JSX формы восстановления с переходом к шагу ввода кода.
 */
export const ForgotPasswordForm = () => {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();

  const { sendRecoveryCode, isPending, isSuccess, isError, errorMessage } = usePasswordRecovery();
  const { register, handleSubmit, getValues, reset, formState } = useForgotPasswordForm();
  const { errors, isValid } = formState;

  const setEmail = usePasswordRecoveryStore((state) => state.setEmail);
  const translateError = (message: unknown) => translateFormErrorMessage(message, t);

  // Отправляет email на API восстановления пароля.
  const onSubmit = (data: ForgotPasswordFormValues) => {
    sendRecoveryCode(data.email);
  };

  // После успеха сохраняет email и переводит пользователя к вводу кода.
  useEffect(() => {
    if (isSuccess) {
      const email = getValues('email');
      setEmail(email);
      reset();
      navigate(AUTH_ROUTES.verifyCode);
    }
  }, [isSuccess, navigate, getValues, setEmail, reset]);

  return (
    <AuthFormShell
      gap="sm"
      headerSlot={<AuthStepHeader title={t('forgot_password.title')} onBack={() => navigate(AUTH_ROUTES.login)} />}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex w-full flex-col gap-6">
        <div className="flex w-full flex-col gap-6">
          <div className="flex w-full flex-col gap-5">
            <div className="flex w-full flex-col gap-3">
              <Label className="py-0.5">{t('forgot_password.email_label')}</Label>
              <Input
                type="email"
                {...register('email')}
                placeholder={t('forgot_password.email_placeholder')}
              />
              <FormError message={translateError(errors.email?.message)} />
            </div>
          </div>
          {isError && errorMessage && <p className="text-center font-inter text-danger text-sm">{errorMessage}</p>}
          <div className="flex w-full flex-col items-center gap-5">
            <Button type="submit" variant="primary" size="lg" className="w-full text-base" disabled={!isValid || isPending}>
              {isPending ? t('forgot_password.submitting') : t('forgot_password.submit')}
            </Button>
            <AuthNavLink text={t('login.no_account')} linkText={t('login.sign_up')} onClick={() => navigate(AUTH_ROUTES.register)} />
          </div>
        </div>
      </form>
    </AuthFormShell>
  );
};
