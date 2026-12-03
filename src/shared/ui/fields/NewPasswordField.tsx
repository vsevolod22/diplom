import type { ComponentPropsWithRef } from 'react';

type Props = Omit<ComponentPropsWithRef<'input'>, 'type' | 'autoComplete' | 'required' | 'maxLength'> & {
  id: string;
  label: string;
};

export function NewPasswordField({ id, label, ref, ...props }: Props) {
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input
        {...props}
        ref={ref}
        id={id}
        type="password"
        autoComplete="new-password"
        required
        maxLength={128}
      />
    </>
  );
}
