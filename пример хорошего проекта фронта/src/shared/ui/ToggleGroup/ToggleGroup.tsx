import * as ToggleGroupPrimitive from '@radix-ui/react-toggle-group';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/shared/utils';

const toggleGroupItemVariants = cva(
  [
    'cursor-pointer inline-flex items-center justify-center gap-2 rounded-xl border text-sm font-medium transition-colors',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-fill-primary',
    'disabled:pointer-events-none disabled:opacity-50',
    'data-[state=on]:border-transparent data-[state=on]:bg-primary data-[state=on]:text-on-primary',
    'data-[state=off]:border-fill-quaternary data-[state=off]:bg-fill-secondary data-[state=off]:text-text-tertiary',
  ].join(' '),
  {
    variants: {
      size: {
        default: 'h-9 p-2',
        sm: 'h-8 px-3 text-xs',
        lg: 'h-10 px-5 text-base',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
);

const ToggleGroup = React.forwardRef<
  React.ElementRef<typeof ToggleGroupPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Root>
>(({ className, ...props }, ref) => (
  <ToggleGroupPrimitive.Root
    ref={ref}
    className={cn('flex flex-wrap items-center gap-2', className)}
    {...props}
  />
));
ToggleGroup.displayName = ToggleGroupPrimitive.Root.displayName;

const ToggleGroupItem = React.forwardRef<
  React.ElementRef<typeof ToggleGroupPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof ToggleGroupPrimitive.Item> &
    VariantProps<typeof toggleGroupItemVariants>
>(({ className, size, ...props }, ref) => (
  <ToggleGroupPrimitive.Item
    ref={ref}
    className={cn(toggleGroupItemVariants({ size, className }))}
    {...props}
  />
));
ToggleGroupItem.displayName = ToggleGroupPrimitive.Item.displayName;

export { ToggleGroup, ToggleGroupItem };
