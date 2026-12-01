import { useLogin } from '../../model/api/login/use-login';
import { translateFormErrorMessage } from '@/shared/utils';
import { Button, FormError, Input, Label, Loader } from '@/shared/ui';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useNavigation } from 'react-router-dom';
import { AUTH_ROUTES } from '../../model/constants/auth-routes';
import { useLoginForm, type LoginFormValues } from '../../model/form/login-form.control';
import { AuthFormShell } from '../../ui/AuthFormShell/AuthFormShell';
import { AuthNavLink } from '../../ui/AuthNavLink/AuthNavLink';
import { PasswordInput } from '../../ui/PasswordInput/PasswordInput';

/**
 * Рендерит форму входа с переходами к восстановлению пароля и регистрации.
 * @returns JSX формы авторизации с валидацией, ошибками и обработчиком отправки.
 */
export const LoginForm = () => {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();
  const navigation = useNavigation();

  const { login, isPending, isSuccess, isError, errorMessage } = useLogin();
  const { register, handleSubmit, formState } = useLoginForm();
  const { errors, isDirty, isValid } = formState;
  
  const translateError = (message: unknown) => translateFormErrorMessage(message, t);

  // После успешного входа переводит пользователя на главную страницу.
  useEffect(() => {
    if (isSuccess) {
      navigate(AUTH_ROUTES.home, { replace: true });
    }
  }, [isSuccess, navigate]);

  // Признак перехода на защищённую домашнюю страницу после успешного входа.
  const isRedirectingToHome =
    navigation.state !== 'idle' && navigation.location?.pathname === AUTH_ROUTES.home;

  if (isSuccess || isRedirectingToHome) {
    return <Loader type="page" />;
  }

  // Передаёт email и пароль в auth-хук.
  const onSubmit = (data: LoginFormValues) => {
    login(data.email, data.password);
  };

  return (
    <AuthFormShell>
      <form onSubmit={handleSubmit(onSubmit)} className="flex w-full flex-col gap-6">
        <div className="flex w-full flex-col gap-6">
          <div className="flex w-full flex-col gap-3">
            <Label className="flex-1">{t('login.email_label')}</Label>
            <Input type="email" {...register('email')} placeholder={t('login.email_placeholder')} />
            <FormError message={translateError(errors.email?.message)} />
          </div>
          <div className="flex w-full flex-col gap-3">
            <div className="flex items-center justify-between">
              <Label className="flex-1">{t('login.password_label')}</Label>
              <button
                type="button"
                onClick={() => navigate(AUTH_ROUTES.forgotPassword)}
                className="cursor-pointer text-primary text-sm leading-tight hover:underline"
              >
                {t('login.forgot_password')}
              </button>
            </div>
            <PasswordInput {...register('password')} placeholder={t('login.password_placeholder')} />
            <FormError message={translateError(errors.password?.message)} />
          </div>
        </div>

        {isError && errorMessage && <p className="text-center font-inter text-danger text-sm">{errorMessage}</p>}

        <div className="flex w-full flex-col items-center gap-5">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            disabled={isPending || (isDirty && !isValid)}
          >
            {t('login.submit')}
          </Button>
          <AuthNavLink text={t('login.no_account')} linkText={t('login.sign_up')} onClick={() => navigate(AUTH_ROUTES.register)} />
        </div>
      </form>
    </AuthFormShell>
  );
};
