import { translateFormErrorMessage } from '@/shared/utils';
import { Button, FormError, Label } from '@/shared/ui';
import { useEffect, useState } from 'react';
import { useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { PasswordResetCodeVerifyRequestDTO } from '@/shared/api/kubb/types';
import { AUTH_ROUTES } from '../../model/constants/auth-routes';
import { usePasswordRecovery } from '../../model/api/password-recovery/use-password-recovery';
import { useVerifyRecoveryCode } from '../../model/api/password-recovery/use-verify-code';
import type { VerifyCodeFormValues } from '../../model/form/verify-code-form.control';
import { useVerifyCodeForm } from '../../model/form/verify-code-form.control';

import { usePasswordRecoveryStore } from '../../model/store/passwordRecoveryStore';
import { AuthFormShell } from '../../ui/AuthFormShell/AuthFormShell';
import { AuthNavLink } from '../../ui/AuthNavLink/AuthNavLink';
import { AuthStepHeader } from '../../ui/AuthStepHeader/AuthStepHeader';
import {
  RECOVERY_CODE_LENGTH,
  RECOVERY_CODE_RESEND_TIMEOUT_SECONDS,
  formatRecoveryCountdown,
  getNextRecoveryCountdownValue,
} from '../../model/utils/recovery-code';
import { VerificationCodeInput } from '../../ui/VerificationCodeInput/VerificationCodeInput';

/**
 * Принимает код восстановления, проверяет его и открывает шаг смены пароля.
 * @returns JSX формы ввода кода с таймером повторной отправки и переходами между шагами.
 */
export const VerifyCodeForm = () => {
  const { t } = useTranslation('auth');
  const navigate = useNavigate();

  const { verifyCode, isPending, isError, data } = useVerifyRecoveryCode();
  const { sendRecoveryCode, isPending: isResending } = usePasswordRecovery();
  const { setValue, control, handleSubmit, reset, formState } = useVerifyCodeForm();
  const { errors } = formState;

  // Хранит оставшееся время до повторной отправки кода.
  const [timeLeft, setTimeLeft] = useState(RECOVERY_CODE_RESEND_TIMEOUT_SECONDS);
  const email = usePasswordRecoveryStore((state) => state.email);
  const setToken = usePasswordRecoveryStore((state) => state.setToken);

  const code = useWatch({ control, name: 'code', defaultValue: '' });
  const translateError = (message: unknown) => translateFormErrorMessage(message, t);
  const canSubmitCode = Boolean(email) && code.length === RECOVERY_CODE_LENGTH;

  // Уменьшает таймер повторной отправки раз в секунду.
  useEffect(() => {
    if (timeLeft <= 0) {
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft((previous) => getNextRecoveryCountdownValue(previous));
    }, 1000);

    return () => clearInterval(timer);
  }, [timeLeft]);

  // После успешной проверки сохраняет токен и открывает форму смены пароля.
  useEffect(() => {
    const token = data && 'token' in data && typeof data.token === 'string' ? data.token : null;
    if (!token) {
      return;
    }

    setToken(token);
    reset();
    navigate(AUTH_ROUTES.resetPassword);
  }, [data, setToken, navigate, reset]);

  // Возвращает к первому шагу, если email восстановления не сохранён.
  useEffect(() => {
    if (!email) {
      navigate(AUTH_ROUTES.forgotPassword);
    }
  }, [email, navigate]);

  // Проверяет код только когда данных достаточно для запроса.
  const onSubmit = (values: VerifyCodeFormValues) => {
    if (!email || values.code.length !== RECOVERY_CODE_LENGTH) {
      return;
    }
    const parsedCode = Number.parseInt(values.code, 10);
    if (!Number.isFinite(parsedCode)) {
      return;
    }

    const payload: PasswordResetCodeVerifyRequestDTO = {
      email,
      code: parsedCode,
    };
    verifyCode(payload);
  };


  // Отправляет код повторно и перезапускает таймер ожидания.
  const handleResend = () => {
    if (email) {
      sendRecoveryCode(email);
      setTimeLeft(RECOVERY_CODE_RESEND_TIMEOUT_SECONDS);
      reset();
    }
  };

  return (
    <AuthFormShell
      gap="sm"
      headerSlot={
        <AuthStepHeader
          title={t('verification.enter_code_title')}
          description={t('verification.enter_code_description')}
          onBack={() => navigate(AUTH_ROUTES.forgotPassword)}
          className="flex w-full flex-col items-start gap-3 sm:w-96"
        />
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex w-full flex-col gap-6">
        <div className="flex w-full flex-col gap-3">
          <Label className="py-0.5">{t('verification.code_label')}</Label>
          <VerificationCodeInput
            code={code}
            hasError={isError || Boolean(errors.code)}
            onChange={(value) => {
              setValue('code', value, { shouldDirty: true, shouldValidate: true });
            }}
          />
          <FormError message={translateError(errors.code?.message)} />
          <div className="text-center font-inter font-normal text-text-primary text-xs">
            {timeLeft > 0 ? (
              t('verification.resend_in', { time: formatRecoveryCountdown(timeLeft) })
            ) : (
              <button
                type="button"
                onClick={handleResend}
                disabled={isResending}
                className="cursor-pointer text-button-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isResending ? t('verification.resend_pending') : t('verification.resend')}
              </button>
            )}
          </div>
        </div>
        <div className="flex w-full flex-col gap-6">
          <div className="flex w-full flex-col items-center gap-5">
            <Button type="submit" variant="primary" size="lg" className="w-full text-base" disabled={!canSubmitCode || isPending}>
              {isPending ? t('verification.submitting') : t('verification.submit')}
            </Button>
            <AuthNavLink text={t('login.no_account')} linkText={t('login.sign_up')} onClick={() => navigate(AUTH_ROUTES.register)} />
          </div>
        </div>
      </form>
    </AuthFormShell>
  );
};
