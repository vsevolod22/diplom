import { useState, type FormEvent, type MouseEvent } from 'react';
import { useRateLimitWait, type RateLimitWait } from '@/features/auth/model/useRateLimitWait';
import {
  checkSubmission,
  passwordError,
  passwordFeedback,
  type AccountSecurityAction,
  type AccountSecurityDraft,
  type FieldError,
} from './securityValidation';
import { useSecurityFocus, type SecurityFocusOptions } from './useSecurityFocus';

export type SecurityFormProps = SecurityFocusOptions & {
  draft: AccountSecurityDraft;
  disabled: boolean;
  pendingAction: AccountSecurityAction | 'logout' | null;
  onClearError: () => void;
  rateLimit?: (RateLimitWait & { action: AccountSecurityAction }) | null;
  onChange: (draft: AccountSecurityDraft) => void;
  onSubmit: (action: AccountSecurityAction) => void;
};

function useSecurityLimits(limit: SecurityFormProps['rateLimit']) {
  const changeWait = useRateLimitWait(limit?.action === 'change-password' ? limit : null);
  const revokeWait = useRateLimitWait(limit?.action === 'revoke-all' ? limit : null);

  return (action: AccountSecurityAction) => {
    const wait = action === 'change-password' ? changeWait : revokeWait;

    if (limit?.action === action && (wait.active || limit.retryAt > Date.now())) {
      wait.showWaitToast();

      return true;
    }

    return false;
  };
}

export function useSecurityForm(props: SecurityFormProps) {
  const { draft, disabled, pendingAction, openSection, onClearError, onChange, onSubmit } = props;
  const limited = useSecurityLimits(props.rateLimit);
  const [revokeConfirmed, setRevokeConfirmed] = useState(false);
  const [missingConfirmation, setMissingConfirmation] = useState(false);
  const [newPasswordBlurred, setNewPasswordBlurred] = useState(false);
  const [fieldError, setFieldError] = useState<FieldError | null>(null);
  const focus = useSecurityFocus(props);
  const feedback = passwordFeedback(draft, fieldError, newPasswordBlurred);

  function change(patch: Partial<AccountSecurityDraft>) {
    setRevokeConfirmed(false);
    focus.closeDialog();
    const edited = { ...draft, ...patch };

    // Editing the new password can also resolve a mismatch in the confirmation field.
    if (fieldError && !passwordError(fieldError.field, edited)) {
      setFieldError(null);
    }

    onChange(edited);
  }

  function submit(form: HTMLFormElement, action: AccountSecurityAction, passwordConfirmed = false) {
    if (disabled || limited(action)) {
      return;
    }

    // Confirmation returns through the same checks, including a newly imposed rate limit.
    const result = checkSubmission(action, draft, { revokeConfirmed, passwordConfirmed });

    if (result.step === 'invalid') {
      if (action === 'revoke-all') {
        setRevokeConfirmed(false);
      }

      onClearError();
      setFieldError(result.error);
      const input = form.elements.namedItem(result.error.field);

      if (input instanceof HTMLInputElement) {
        input.focus();
      }

      return;
    }

    if (result.step === 'confirm-revoke') {
      setMissingConfirmation(true);
      form.querySelector<HTMLInputElement>('#account-revoke-confirmation')?.focus();

      return;
    }

    if (result.step === 'confirm-password') {
      focus.openDialog(form);

      return;
    }

    setRevokeConfirmed(false);
    setFieldError(null);
    onSubmit(action);
  }

  function section<Action extends AccountSecurityAction>(action: Action) {
    const field = action === 'revoke-all' ? 'revokePassword' : 'currentPassword';

    return {
      action,
      open: openSection === action,
      pending: pendingAction === action,
      disabled,
      current: {
        name: field,
        value: draft[field],
        error: feedback[field],
        change: (value: string) => change({ [field]: value }),
      },
      onToggle: (event: MouseEvent<HTMLElement>) => focus.toggle(action, event),
      onSubmit: (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        submit(event.currentTarget, action);
      },
    };
  }

  const { confirmForm } = focus;

  return {
    root: focus.root,
    password: {
      ...section('change-password'),
      formRef: focus.passwordForm,
      newPassword: {
        value: draft.newPassword,
        ...feedback.newPassword,
        blur: () => {
          if (draft.newPassword) {
            setNewPasswordBlurred(true);
          }
        },
        change: (newPassword: string) => {
          setNewPasswordBlurred(false);
          change({ newPassword });
        },
      },
      confirmation: {
        value: draft.confirmation,
        error: feedback.confirmation,
        change: (confirmation: string) => change({ confirmation }),
      },
      dialog:
        confirmForm && openSection === 'change-password' && !disabled
          ? {
              form: confirmForm,
              focusConfirm: focus.resumeConfirm,
              onCancel: focus.closeDialog,
              onConfirm: () => submit(confirmForm, 'change-password', true),
            }
          : null,
    },
    revoke: {
      ...section('revoke-all'),
      confirmed: revokeConfirmed,
      missingConfirmation,
      confirm: (checked: boolean) => {
        setMissingConfirmation(false);
        setRevokeConfirmed(checked);
      },
    },
  };
}
