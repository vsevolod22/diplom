import type { ComponentPropsWithRef } from 'react';
import { Button } from './Button';

type GuardedButtonProps = Omit<ComponentPropsWithRef<typeof Button>, 'type'>;

export function GuardedButton({
  'aria-disabled': ariaDisabled,
  onClick,
  variant = 'secondary',
  ...props
}: GuardedButtonProps) {
  return (
    <Button
      {...props}
      type="button"
      variant={variant}
      aria-disabled={ariaDisabled}
      onClick={(event) => {
        if (ariaDisabled === true || ariaDisabled === 'true') {
          return;
        }

        onClick?.(event);
      }}
    />
  );
}
