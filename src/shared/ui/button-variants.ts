export const buttonVariants = {
  primary: 'scan-button scan-button--primary',
  secondary: 'scan-button scan-button--secondary',
  ghost: 'scan-button scan-button--ghost',
  'account-primary': 'demo-auth__submit',
  'account-secondary': 'demo-auth__submit demo-auth__submit--secondary',
  'account-danger': 'demo-auth__submit demo-auth__submit--danger',
} as const;

export type ButtonVariant = keyof typeof buttonVariants;
