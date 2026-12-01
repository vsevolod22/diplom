import * as SelectPrimitive from '@radix-ui/react-select';
import { ChevronDownIcon } from 'lucide-react';
import * as React from 'react';

import { cn } from '@/shared/utils';

interface SelectProps extends React.ComponentProps<typeof SelectPrimitive.Root> {
  title?: string;
}

function Select({ title, ...props }: SelectProps) {
  return (
    <div className={cn('flex w-full flex-col gap-3')}>
      {title && <p className="text-sm leading-tight">{title}</p>}
      <SelectPrimitive.Root data-slot="select" {...props} />
    </div>
  );
}

function SelectGroup({ ...props }: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return <SelectPrimitive.Group data-slot="select-group" {...props} />;
}

function SelectValue({ ...props }: React.ComponentProps<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />;
}

function SelectTrigger({
  className,
  size = 'default',
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger> & {
  size?: 'sm' | 'default' | 'lg';
}) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      className={cn(
        // Базовые стили под дизайн проекта
        'flex w-full items-center justify-between gap-2 rounded-xl border border-fill-quaternary bg-transparent light:bg-white px-3 py-3 font-medium text-sm text-text-tertiary outline-none transition-colors lg:font-semibold',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'data-placeholder:text-text-secondary',
        // Размеры
        'data-[size=default]:h-12',
        'data-[size=sm]:h-10',
        'data-[size=lg]:h-12',
        // Стили для содержимого
        '*:data-[slot=select-value]:line-clamp-1',
        '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg]:text-text-secondary',
        className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDownIcon className="h-6 w-6" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

function SelectContent({
  className,
  children,
  position = 'popper',
  align = 'start',
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        data-slot="select-content"
        className={cn(
          'overflow-hidden rounded-xl border-none bg-fill-primary light:bg-white shadow-lg',
          'data-[state=closed]:animate-out data-[state=open]:animate-in',
          'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
          'data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
          'relative z-50 max-h-96 min-w-32',
          position === 'popper' &&
            'data-[side=left]:-translate-x-1 data-[side=top]:-translate-y-1 data-[side=right]:translate-x-1 data-[side=bottom]:translate-y-1',
          className,
        )}
        position={position}
        align={align}
        {...props}
      >
        <SelectPrimitive.Viewport
          className={cn(position === 'popper' && 'w-full min-w-(--radix-select-trigger-width)')}
        >
          {children}
        </SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

function SelectLabel({ className, ...props }: React.ComponentProps<typeof SelectPrimitive.Label>) {
  return (
    <SelectPrimitive.Label
      data-slot="select-label"
      className={cn('px-2 py-1.5 text-muted-foreground text-xs', className)}
      {...props}
    />
  );
}

function SelectItem({ className, children, ...props }: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        // Стили пункта под дизайн проекта
        'relative flex w-full cursor-pointer items-center gap-2 p-3 font-semibold text-sm text-text-secondary',
        'select-none bg-fill-primary outline-none transition-colors',
        'hover:bg-fill-secondary focus:bg-fill-secondary',
        'data-[state=checked]:bg-fill-secondary data-[state=checked]:text-text-tertiary',
        'data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
        className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}

function SelectSeparator({ className, ...props }: React.ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn('-mx-1 pointer-events-none my-1 h-px bg-border', className)}
      {...props}
    />
  );
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
};
