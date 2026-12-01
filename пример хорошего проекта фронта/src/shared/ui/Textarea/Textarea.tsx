import * as React from 'react';

import { cn } from '@/shared/utils';

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<'textarea'>>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        data-slot="textarea"
        className={cn(
          'min-h-16 w-full rounded-xl bg-fill-primary px-3 py-3 font-medium',
          'outline outline-1 outline-fill-quaternary outline-offset-[-1px]',
          'font-medium text-sm text-text-tertiary leading-5 placeholder:text-text-secondary',
          'transition-colors transition-shadow duration-200',
          'focus-visible:outline-primary focus-visible:ring-1 focus-visible:ring-primary',
          'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
          'resize-none',
          className,
        )}
        {...props}
      />
    );
  },
);

Textarea.displayName = 'Textarea';

export { Textarea };
