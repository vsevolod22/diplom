import type { ComponentPropsWithRef } from 'react';

type Props = Omit<ComponentPropsWithRef<'input'>, 'type' | 'autoComplete' | 'required' | 'maxLength'> & {
  id: string;
  label: string;
};

export function EmailField({ id, label, ref, ...props }: Props) {
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input {...props} ref={ref} id={id} type="email" autoComplete="email" required maxLength={254} />
    </>
  );
}
