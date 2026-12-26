import { useRef, useState, type ChangeEvent, type FocusEvent } from 'react';
import { useRateLimitWait, type RateLimitWait } from '@/features/auth/model/useRateLimitWait';
import { normalizeAuthEmail, validAuthPassword } from '@/shared/api/auth/accountSecurity';
import { guestEmail, updateLinkedEmail } from './guestEmail';
import { passwordGuidance, passwordLength } from './passwordGuidance';
import type { AuthEntryContext } from './useEntryNavigation';

type SubmitFocus = 'email' | 'password' | 'submit' | null;

type FormOptions = AuthEntryContext & {
  registrationState: ReturnType<AuthEntryContext['registration']['read']>;
  busy: boolean;
  setError: (message: string) => void;
};

function passwordFeedback(password: string, registering: boolean, checkPassword: boolean) {
  const length = passwordLength(password);
  const error = checkPassword ? length.error : '';
  const guidance = registering ? passwordGuidance(password, length) : null;
  const description =
    [error ? 'auth-password-error' : null, registering ? 'auth-password-guide' : null]
      .filter(Boolean)
      .join(' ') || undefined;

  return { error, guidance, description, invalidLength: Boolean(registering && password && length.error) };
}

export function useCredentialForm({
  mode,
  queryClient,
  entryKey,
  registration,
  registrationState,
  busy,
  setError,
}: FormOptions) {
  const registering = mode === 'register';
  const [initialDraft] = useState(() => (registering ? registration.draft : null));
  const [email, setEmail] = useState(() =>
    mode === 'login' ? guestEmail(queryClient, 'login', entryKey) : (initialDraft?.email ?? ''),
  );
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [submitFocus, setSubmitFocus] = useState<SubmitFocus>(null);
  const [loginRateLimit, setCredentialRateLimit] = useState<RateLimitWait | null>(null);
  const rateLimit = registering ? registrationState.rateLimit : loginRateLimit;
  const wait = useRateLimitWait(rateLimit, busy);
  const [invalidEmail, setInvalidEmail] = useState(false);
  const [checkPassword, setCheckPassword] = useState(false);
  const [agreementAccepted, setAgreementAccepted] = useState(initialDraft?.agreementAccepted ?? false);
  const [agreementError, setAgreementError] = useState(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const agreementCheckbox = useRef<HTMLInputElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);

  function validate() {
    if (rateLimit && rateLimit.retryAt > Date.now()) {
      wait.showWaitToast();

      return false;
    }

    if (rateLimit) {
      setCredentialRateLimit(null);
    }

    const emailRejected = emailInput.current?.validity.typeMismatch || !normalizeAuthEmail(email);
    const passwordRejected = !emailRejected && !validAuthPassword(password);
    setInvalidEmail(emailRejected);

    if (passwordRejected) {
      setCheckPassword(true);
    }

    if (emailRejected || passwordRejected) {
      setError('');
      (emailRejected ? emailInput : passwordInput).current?.focus();

      return false;
    }

    if (registering && !agreementAccepted) {
      setError('');
      setAgreementError(true);
      agreementCheckbox.current?.focus();

      return false;
    }

    return true;
  }

  function beginSubmission() {
    // Keep the initiating control focusable while the operation lock blocks repeat submissions.
    const focused = document.activeElement;
    setSubmitFocus(
      focused === emailInput.current
        ? 'email'
        : focused === passwordInput.current
          ? 'password'
          : focused === submitButton.current
            ? 'submit'
            : null,
    );

    if (registering) {
      registration.update({ busy: true });
      setPasswordVisible(false);
    }
  }

  function inputState(field: 'email' | 'password') {
    return { disabled: busy && submitFocus !== field, readOnly: busy && submitFocus === field };
  }

  function changeEmail(event: ChangeEvent<HTMLInputElement>) {
    const { value, validity } = event.currentTarget;
    setEmail(value);

    if (mode === 'login') {
      updateLinkedEmail(queryClient, 'login', entryKey, value);
    }

    if (registering && registrationState.error && !registrationState.busy) {
      registration.update({ busy: false, rateLimit: registrationState.rateLimit });
    }

    if (!validity.typeMismatch && normalizeAuthEmail(value)) {
      setInvalidEmail(false);
    }
  }

  function blurEmail(event: FocusEvent<HTMLInputElement>) {
    const { value, validity } = event.currentTarget;

    if (value && (validity.typeMismatch || !normalizeAuthEmail(value))) {
      setInvalidEmail(true);
    }
  }

  function changePassword(event: ChangeEvent<HTMLInputElement>) {
    const { value } = event.currentTarget;
    setPassword(value);

    if (validAuthPassword(value)) {
      setCheckPassword(false);
    }
  }

  function changeAgreement(event: ChangeEvent<HTMLInputElement>) {
    setAgreementAccepted(event.currentTarget.checked);

    if (event.currentTarget.checked) {
      setAgreementError(false);
    }
  }

  const fields = {
    email: {
      ref: emailInput,
      value: email,
      invalid: invalidEmail,
      invalidAddress: !invalidEmail && Boolean(email) && !normalizeAuthEmail(email),
      onBlur: blurEmail,
      onChange: changeEmail,
      ...inputState('email'),
    },
    password: {
      ref: passwordInput,
      value: password,
      visible: passwordVisible,
      ...passwordFeedback(password, registering, checkPassword),
      ...inputState('password'),
      onBlur: () => {
        if (registering && password) {
          setCheckPassword(true);
        }
      },
      onChange: changePassword,
      toggleVisibility: () => setPasswordVisible((visible) => !visible),
    },
    agreement: {
      ref: agreementCheckbox,
      accepted: agreementAccepted,
      error: agreementError,
      onChange: changeAgreement,
    },
    submit: {
      ref: submitButton,
      disabled: busy && submitFocus !== 'submit',
      ariaDisabled: busy && submitFocus === 'submit' ? true : undefined,
    },
  };

  const submission = {
    email,
    password,
    validate,
    begin: beginSubmission,
    setRateLimit: setCredentialRateLimit,
    clearPassword: () => {
      setPassword('');
      setPasswordVisible(false);
    },
  };

  return { fields, rateLimit, submission };
}

export type CredentialForm = ReturnType<typeof useCredentialForm>;
