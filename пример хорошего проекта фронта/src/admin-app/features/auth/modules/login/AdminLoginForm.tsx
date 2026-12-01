import { Button, FormError, Input, Label, Loader } from '@/shared/ui';
import { translateFormErrorMessage } from '@/shared/utils';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useNavigation } from 'react-router-dom';
import { useAdminLogin } from '../../model/api/use-admin-login';
import { ADMIN_AUTH_ROUTES } from '../../model/constants/auth-routes';
import { type AdminLoginFormValues, useAdminLoginForm } from '../../model/form/login-form';
import { AdminAuthShell } from '../../ui/AdminAuthShell';
import { PasswordInput } from '../../ui/PasswordInput';

export const AdminLoginForm = () => {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();
  const navigation = useNavigation();

  const { login, isPending, isSuccess, isError, errorMessage } = useAdminLogin();
  const { register, handleSubmit, formState } = useAdminLoginForm();
  const { errors, isDirty, isValid } = formState;

  const translateError = (message: unknown) => translateFormErrorMessage(message, t);

  useEffect(() => {
    if (isSuccess) {
      navigate(ADMIN_AUTH_ROUTES.home, { replace: true });
    }
  }, [isSuccess, navigate]);

  const isRedirectingToHome =
    navigation.state !== 'idle' && navigation.location?.pathname === ADMIN_AUTH_ROUTES.home;

  if (isSuccess || isRedirectingToHome) {
    return <Loader type="page" />;
  }

  const onSubmit = (data: AdminLoginFormValues) => {
    login(data.email, data.password);
  };

  return (
    <AdminAuthShell>
      <form onSubmit={handleSubmit(onSubmit)} className="flex w-full flex-col gap-6">
        <div className="flex w-full flex-col gap-6">
          <div className="flex w-full flex-col gap-3">
            <Label className="flex-1">{t('login.email_label')}</Label>
            <Input type="email" {...register('email')} placeholder={t('login.email_placeholder')} />
            <FormError message={translateError(errors.email?.message)} />
          </div>
          <div className="flex w-full flex-col gap-3">
            <Label className="flex-1">{t('login.password_label')}</Label>
            <PasswordInput {...register('password')} placeholder={t('login.password_placeholder')} />
            <FormError message={translateError(errors.password?.message)} />
          </div>
        </div>

        {isError && errorMessage && (
          <p className="text-center font-inter text-danger text-sm">{errorMessage}</p>
        )}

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
        </div>
      </form>
    </AdminAuthShell>
  );
};
