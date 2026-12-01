import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import SearchIcon from '@/assets/icons/Search.svg?react';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/shared/ui';
import { cn } from '@/shared/utils';

type AdminSearchFieldProps = ComponentPropsWithoutRef<typeof InputGroupInput> & {
  iconClassName?: string;
  inputGroupClassName?: string;
};

export const AdminSearchField = forwardRef<HTMLInputElement, AdminSearchFieldProps>(
  ({ className, iconClassName, inputGroupClassName, ...props }, ref) => {
    return (
      <InputGroup className={inputGroupClassName}>
        <InputGroupAddon>
          <SearchIcon className={cn('size-5 text-text-secondary', iconClassName)} />
        </InputGroupAddon>
        <InputGroupInput ref={ref} className={className} {...props} />
      </InputGroup>
    );
  },
);

AdminSearchField.displayName = 'AdminSearchField';
