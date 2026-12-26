import type { QueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { EMAIL_HINT, normalizeAuthEmail, validAuthPassword } from '@/shared/api/auth/accountSecurity';
import { guestEmail, updateLinkedEmail } from '../guestEmail';
import { passwordLength } from '../passwordGuidance';

export type PasswordResetMode = 'request' | 'confirm';
type FieldError = { field: 'email' | 'password' | 'confirmation'; message: string };

export function usePasswordResetDraft(mode: PasswordResetMode, client: QueryClient, locationKey: string) {
  const firstField = useRef<HTMLInputElement>(null);
  const confirmationField = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState(() =>
    mode === 'request' ? guestEmail(client, 'recovery', locationKey) : '',
  );
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<FieldError | null>(null);
  const [passwordBlurred, setPasswordBlurred] = useState(false);
  const [confirmForm, setConfirmForm] = useState<HTMLFormElement | null>(null);
  const length = passwordLength(password);

  const clearErrors = useCallback(() => {
    setError('');
    setFieldError(null);
  }, []);

  // The linked email belongs to the history entry and survives URL cleanup.
  const reset = useCallback(() => {
    setPassword('');
    setConfirmForm(null);
    setConfirmation('');
    clearErrors();
    setPasswordBlurred(false);
  }, [clearErrors]);

  function clearPasswords() {
    setPassword('');
    setConfirmation('');
  }

  function showFieldError(field: FieldError['field'], message: string) {
    setError('');
    setFieldError({ field, message });

    return false;
  }

  function validateAndConfirm(form: HTMLFormElement, confirmed: boolean, hasSecret: boolean) {
    if (mode === 'request') {
      return firstField.current?.validity.typeMismatch || !normalizeAuthEmail(email)
        ? showFieldError('email', EMAIL_HINT)
        : true;
    }

    if (!hasSecret) {
      return false;
    }

    if (length.error) {
      return showFieldError('password', length.error);
    }

    if (password !== confirmation) {
      return showFieldError('confirmation', 'Пароль и его повтор не совпадают.');
    }

    if (!confirmed) {
      setConfirmForm(form);
    }

    return confirmed;
  }

  function changeEmail(input: HTMLInputElement, ready: boolean) {
    const { value, validity } = input;
    setEmail(value);
    updateLinkedEmail(client, 'recovery', locationKey, value);

    if (ready && fieldError?.field === 'email' && !validity.typeMismatch && normalizeAuthEmail(value)) {
      setFieldError(null);
    }
  }

  function checkConfirmation(matches: boolean, ready: boolean) {
    if (ready && fieldError?.field === 'confirmation' && matches) {
      setFieldError(null);
    }
  }

  function changePassword(value: string, ready: boolean) {
    setPassword(value);
    setPasswordBlurred(false);

    if (fieldError?.field === 'password' && validAuthPassword(value)) {
      setFieldError(null);
    }

    checkConfirmation(value === confirmation, ready);
  }

  function changeConfirmation(value: string, ready: boolean) {
    setConfirmation(value);
    checkConfirmation(value === password, ready);
  }

  function blurPassword() {
    if (password) {
      setPasswordBlurred(true);
    }
  }

  return {
    reset,
    clearPasswords,
    clearErrors,
    validateAndConfirm,
    error,
    setError,
    confirmForm,
    cancelConfirmation: () => setConfirmForm(null),
    fields: {
      firstField,
      confirmationField,
      fieldError,
      email,
      password,
      confirmation,
      passwordError: passwordBlurred || fieldError?.field === 'password' ? length.error : '',
      invalidPassword: Boolean(password && length.error),
      changeEmail,
      changePassword,
      changeConfirmation,
      blurPassword,
    },
  };
}

export type PasswordResetFields = ReturnType<typeof usePasswordResetDraft>['fields'];
