import { passwordLength } from '../../passwordGuidance';

export type AccountSecurityDraft = {
  currentPassword: string;
  revokePassword: string;
  newPassword: string;
  confirmation: string;
};
export type AccountSecurityAction = 'change-password' | 'revoke-all';
type PasswordField = keyof AccountSecurityDraft;
export type FieldError = { action: AccountSecurityAction; field: PasswordField };

const fields: Record<AccountSecurityAction, readonly PasswordField[]> = {
  'change-password': ['currentPassword', 'newPassword', 'confirmation'],
  'revoke-all': ['revokePassword'],
};

export function passwordError(field: PasswordField, draft: AccountSecurityDraft) {
  if (field === 'confirmation') {
    return draft.newPassword === draft.confirmation ? '' : 'Новый пароль и его повтор не совпадают.';
  }

  return passwordLength(draft[field]).error;
}

type Submission =
  | { step: 'invalid'; error: FieldError }
  | { step: 'confirm-revoke' | 'confirm-password' | 'submit' };

export function checkSubmission(
  action: AccountSecurityAction,
  draft: AccountSecurityDraft,
  { revokeConfirmed, passwordConfirmed }: { revokeConfirmed: boolean; passwordConfirmed: boolean },
): Submission {
  const field = fields[action].find((candidate) => passwordError(candidate, draft));

  if (field) {
    return { step: 'invalid', error: { action, field } };
  }

  if (action === 'revoke-all' && !revokeConfirmed) {
    return { step: 'confirm-revoke' };
  }

  if (action === 'change-password' && !passwordConfirmed) {
    return { step: 'confirm-password' };
  }

  return { step: 'submit' };
}

export function passwordFeedback(draft: AccountSecurityDraft, error: FieldError | null, blurred: boolean) {
  const length = passwordLength(draft.newPassword);
  const showLengthError = blurred || (error?.action === 'change-password' && error.field === 'newPassword');

  function feedback(action: AccountSecurityAction, field: PasswordField) {
    if (error?.action !== action || error.field !== field) {
      return null;
    }

    return { id: `account-${action}-${field}-error`, message: passwordError(field, draft) };
  }

  return {
    currentPassword: feedback('change-password', 'currentPassword'),
    revokePassword: feedback('revoke-all', 'revokePassword'),
    confirmation: feedback('change-password', 'confirmation'),
    newPassword: {
      invalid: Boolean(draft.newPassword && length.error),
      error: showLengthError ? length.error : '',
    },
  };
}
