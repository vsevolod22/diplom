import { useRegister } from '../../model/api/register/use-register';
import OfferPdfRu from '@/shared/assets/Auth/Оферта_о_предоставлении_доступа_к_Сервису_«AutoBrief».pdf?url';
import PrivacyPdfRu from '@/shared/assets/Auth/Политика_конфиденциальности_сервиса_«AutoBrief».pdf?url';
import { translateFormErrorMessage } from '@/shared/utils';
import { Button, Checkbox, FormError, Input, Label, Loader } from '@/shared/ui';
import { useEffect, useState } from 'react';
import { Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate, useNavigation } from 'react-router-dom';
import type { UserRegisterDTO } from '@/shared/api/kubb/types';
import { AUTH_ROUTES } from '../../model/constants/auth-routes';
import { useRegisterForm, type RegisterFormValues } from '../../model/form/register-form.control';
import { AuthFormShell } from '../../ui/AuthFormShell/AuthFormShell';
import { AuthNavLink } from '../../ui/AuthNavLink/AuthNavLink';
import { PasswordInput } from '../../ui/PasswordInput/PasswordInput';
import { PasswordValidatorWatcher } from '../../ui/PasswordValidator/PasswordValidatorWatcher';

/**
 * Рендерит форму регистрации с проверкой пароля и согласием с документами.
 * @returns JSX формы регистрации с отправкой данных и переходом ко входу.
 */
export const RegisterForm = () => {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();
  const navigation = useNavigation();

  const [passwordFocused, setPasswordFocused] = useState(false);

  const { register: registerUser, isPending, isSuccess, isError, errorMessage } = useRegister();
  const { register, control, handleSubmit, formState } = useRegisterForm();
  const { errors, isDirty, isValid } = formState;

  const translateError = (message: unknown) => translateFormErrorMessage(message, t);

  // Редирект на главную после успешной регистрации
  useEffect(() => {
    if (isSuccess) {
      navigate(AUTH_ROUTES.home, { replace: true });
    }
  }, [isSuccess, navigate]);

  // Признак перехода на защищённую домашнюю страницу после успешной регистрации.
  const isRedirectingToHome =
    navigation.state !== 'idle' && navigation.location?.pathname === AUTH_ROUTES.home;

  if (isSuccess || isRedirectingToHome) {
    return <Loader type="page" />;
  }

  // Собирает payload регистрации из значений формы.
  const onSubmit = (data: RegisterFormValues) => {
    const payload: UserRegisterDTO = {
      full_name: data.fullName,
      email: data.email,
      password: data.password,
    };
    registerUser(payload);
  };

  return (
    <AuthFormShell>
      <form onSubmit={handleSubmit(onSubmit)} className="flex w-full flex-col gap-7">
        <div className="flex w-full flex-col gap-5">
          <div className="flex w-full flex-col gap-3">
            <Label className="flex-1">{t('register.name_label')}</Label>
            <Input type="text" {...register('fullName')} placeholder={t('register.name_placeholder')} />
            <FormError message={translateError(errors.fullName?.message)} />
          </div>
          <div className="flex w-full flex-col gap-3">
            <Label className="flex-1">{t('register.email_label')}</Label>
            <Input type="email" {...register('email')} placeholder={t('register.email_placeholder')} />
            <FormError message={translateError(errors.email?.message)} />
          </div>
          <div className="flex w-full flex-col gap-3">
            <Label className="flex-1">{t('register.password_label')}</Label>
            <div className="relative flex w-full items-center">
              <PasswordValidatorWatcher control={control} name="password" isVisible={passwordFocused} />
              <PasswordInput
                {...register('password')}
                onFocus={() => setPasswordFocused(true)}
                onBlur={() => setPasswordFocused(false)}
                placeholder={t('register.password_placeholder')}
              />
            </div>
            <FormError message={translateError(errors.password?.message)} />
          </div>
          <div className="flex w-full flex-col gap-3">
            <Label className="py-0.5">{t('register.confirm_password_label')}</Label>
            <PasswordInput
              {...register('confirmPassword')}
              placeholder={t('register.confirm_password_placeholder')}
            />
            <FormError message={translateError(errors.confirmPassword?.message)} />
          </div>
          <div className="flex w-full flex-col gap-2">
            <div className="flex gap-2">
              <Controller
                name="acceptTerms"
                control={control}
                render={({ field }) => (
                  <Checkbox
                    id={'register-accept-terms'}
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                )}
              />
              <label
                htmlFor={'register-accept-terms'}
                className="cursor-pointer font-inter font-normal text-sm leading-[120%]"
              >
                {t('register.agree_terms')}{' '}
                <a
                  href={OfferPdfRu}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                  onClick={(event) => event.stopPropagation()}
                >
                  {t('register.terms')}
                </a>{' '}
                {t('register.terms_acknowledgement')}{' '}
                <a
                  href={PrivacyPdfRu}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                  onClick={(event) => event.stopPropagation()}
                >
                  {t('register.privacy_policy')}
                </a>
              </label>
            </div>
            <FormError message={translateError(errors.acceptTerms?.message)} />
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
            className="w-full text-base"
            disabled={isPending || (isDirty && !isValid)}
          >
            {t('register.submit')}
          </Button>
          <AuthNavLink
            text={t('register.have_account')}
            linkText={t('register.sign_in')}
            onClick={() => navigate(AUTH_ROUTES.login)}
          />
        </div>
      </form>
    </AuthFormShell>
  );
};
