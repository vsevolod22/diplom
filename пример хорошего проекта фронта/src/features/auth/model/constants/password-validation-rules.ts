interface PasswordValidationRule {
  id: string;
  label: string;
  validator: (password: string) => boolean;
}

export const PASSWORD_VALIDATION_RULES: PasswordValidationRule[] = [
  {
    id: 'minLength',
    label: 'password_requirements.min_length',
    validator: (password) => password.length >= 8,
  },
  {
    id: 'hasNumber',
    label: 'password_requirements.number',
    validator: (password) => /\d/.test(password),
  },
  {
    id: 'hasUppercase',
    label: 'password_requirements.uppercase',
    validator: (password) => /[A-Z]/.test(password),
  },
  {
    id: 'hasLowercase',
    label: 'password_requirements.lowercase',
    validator: (password) => /[a-z]/.test(password),
  },
  {
    id: 'hasSpecial',
    label: 'password_requirements.special',
    validator: (password) => /[^A-Za-z0-9]/.test(password),
  },
];
