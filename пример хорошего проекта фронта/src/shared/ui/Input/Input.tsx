import DangerIcon from '@/assets/icons/Danger.svg?react';
import * as React from 'react';

import { cn } from '@/shared/utils';

export interface InputProps extends React.ComponentProps<'input'> {
  title?: string;
  error?: string;
  children?: React.ReactNode;
  visualDisabled?: boolean;
  keepGroupOpacityOnDisabled?: boolean;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      type = 'text',
      title,
      error,
      children,
      visualDisabled = false,
      keepGroupOpacityOnDisabled = false,
      ...props
    },
    ref,
  ) => {
    const childrenArray = React.Children.toArray(children);
    const hasAddons = childrenArray.length > 0;
    const disabled = props.disabled ?? false;

    const baseInputClasses = cn(
      'h-12 w-full overflow-hidden rounded-xl border border-fill-quaternary bg-transparent light:bg-white p-3',
      'font-semibold text-sm text-text-tertiary leading-tight placeholder:text-text-secondary',
      'transition-shadow duration-250',
      'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary',
      'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
      'data-[visual-disabled=true]:cursor-not-allowed data-[visual-disabled=true]:opacity-50 data-[visual-disabled=true]:focus-visible:ring-0',
      'data-[error=true]:border-danger data-[error=true]:focus-visible:ring-0',
    );

    const inputWithAddonClasses = cn(
      'flex-1 border-0 bg-transparent px-3 py-3 light:bg-white',
      'font-semibold text-sm text-text-tertiary leading-tight placeholder:text-text-secondary',
      'focus-visible:outline-none focus-visible:ring-0',
      'disabled:pointer-events-none disabled:cursor-not-allowed',
      'data-[visual-disabled=true]:cursor-not-allowed data-[visual-disabled=true]:opacity-50',
    );

    const addonWrapperClasses = cn(
      'group/input-group relative flex min-h-12 w-full items-center overflow-hidden rounded-xl border border-fill-quaternary bg-transparent light:bg-white',
      'transition-shadow duration-250 focus-within:outline-none focus-within:ring-1 focus-within:ring-primary',
      'has-[>[data-align=inline-start]]:[&>input]:pl-2',
      'has-[>[data-align=inline-end]]:[&>input]:pr-2',
      'has-[>[data-align=block-start]]:flex-col has-[>[data-align=block-start]]:items-start has-[>[data-align=block-start]]:[&>input]:pb-3',
      'has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-end]]:items-start has-[>[data-align=block-end]]:[&>input]:pt-3',
      'data-[error=true]:border-danger data-[error=true]:focus-within:ring-0',
      'data-[disabled=true]:cursor-not-allowed',
      !keepGroupOpacityOnDisabled && 'data-[disabled=true]:opacity-50',
      'data-[visual-disabled=true]:cursor-not-allowed data-[visual-disabled=true]:opacity-50',
    );

    const inputElement = hasAddons ? (
      <div
        data-slot="input-group"
        data-error={!!error}
        data-disabled={disabled ? 'true' : undefined}
        data-visual-disabled={visualDisabled ? 'true' : undefined}
        className={addonWrapperClasses}
      >
        <input
          ref={ref}
          data-error={!!error}
          data-slot="input-group-control"
          data-visual-disabled={visualDisabled ? 'true' : undefined}
          type={type}
          className={cn(inputWithAddonClasses, className)}
          {...props}
          aria-disabled={disabled || visualDisabled ? true : props['aria-disabled']}
        />
        {childrenArray}
      </div>
    ) : (
      <input
        ref={ref}
        data-error={!!error}
        type={type}
        data-slot="input"
        data-visual-disabled={visualDisabled ? 'true' : undefined}
        className={cn(baseInputClasses, className)}
        {...props}
        aria-disabled={disabled || visualDisabled ? true : props['aria-disabled']}
      />
    );

    return (
      <div className={cn('flex w-full flex-col gap-2.5', className)}>
        {title && <div className="font-medium text-sm leading-tight">{title}</div>}
        {inputElement}
        {error && (
          <div className="flex items-center gap-1.75">
            <DangerIcon />
            <div className="font-medium text-danger text-sm">{error}</div>
          </div>
        )}
      </div>
    );
  },
);

Input.displayName = 'Input';

export { Input };
