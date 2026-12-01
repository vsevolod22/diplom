import { cn } from '@/shared/utils';
import { Search } from 'lucide-react';
import * as React from 'react';

export interface SearchInputProps extends Omit<React.ComponentProps<'input'>, 'type'> {
  onValueChange?: (value: string) => void;
}

function SearchInput({ className, onValueChange, onChange, ...props }: SearchInputProps) {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange?.(e);
    onValueChange?.(e.target.value);
  };

  return (
    <div className="relative w-full">
      <Search
        className="-translate-y-1/2 pointer-events-none absolute top-1/2 left-3 h-5 w-5 text-text-secondary"
        strokeWidth={2}
      />
      <input
        type="text"
        data-slot="search-input"
        className={cn(
          'h-12 w-full rounded-xl border border-fill-quaternary bg-fill-primary pr-3 pl-10',
          'font-semibold text-sm text-text-tertiary leading-tight placeholder:text-text-secondary',
          'transition-colors transition-shadow duration-200',
          'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary',
          'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        onChange={handleChange}
        {...props}
      />
    </div>
  );
}

export { SearchInput };
