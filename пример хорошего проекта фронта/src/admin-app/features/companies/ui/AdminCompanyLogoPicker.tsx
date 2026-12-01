import EditPenIcon from '@/assets/icons/Edit.svg?react';
import { useRef, type ChangeEvent } from 'react';
import { Avatar, AvatarFallback, AvatarImage, FormError, Loader } from '@/shared/ui';
import { cn } from '@/shared/utils';

const ADMIN_COMPANY_LOGO_ACCEPT = 'image/png,image/jpeg,image/jpg,image/gif,image/webp';

interface AdminCompanyLogoPickerProps {
  alt: string;
  ariaLabel?: string;
  avatarClassName?: string;
  buttonClassName?: string;
  className?: string;
  disabled?: boolean;
  fallbackClassName?: string;
  imageUrl?: string | null;
  initials: string;
  isLoading?: boolean;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  validationError?: string | null;
}

export const AdminCompanyLogoPicker = ({
  alt,
  ariaLabel = 'Загрузить логотип компании',
  avatarClassName,
  buttonClassName,
  className,
  disabled = false,
  fallbackClassName,
  imageUrl,
  initials,
  isLoading = false,
  onFileChange,
  validationError,
}: AdminCompanyLogoPickerProps) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className={cn('space-y-2 grid place-content-center', className)}>
      <input
        ref={fileInputRef}
        type="file"
        accept={ADMIN_COMPANY_LOGO_ACCEPT}
        disabled={disabled}
        onChange={(event) => {
          void onFileChange(event);
        }}
        className="hidden"
      />
      <button
        type="button"
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => {
          fileInputRef.current?.click();
        }}
        className={cn(
          'relative inline-flex w-fit cursor-pointer disabled:cursor-not-allowed disabled:opacity-70',
          buttonClassName,
        )}
      >
        <Avatar className={cn('size-32 rounded-[1.25rem] border border-fill-quaternary/70', avatarClassName)}>
          {imageUrl ? <AvatarImage src={imageUrl} alt={alt} /> : null}
          <AvatarFallback
            className={cn(
              'rounded-[1.25rem] bg-fill-tertiary text-xl font-bold text-text-quaternary',
              fallbackClassName,
            )}
          >
            {initials}
          </AvatarFallback>
        </Avatar>
        <span className="absolute -right-1 -bottom-1 inline-flex size-6 items-center justify-center rounded-full bg-primary text-black shadow-lg">
          {isLoading ? (
            <Loader theme="primary" size="small" classNameIcon="size-4 text-white" />
          ) : (
            <EditPenIcon className="size-3.5" />
          )}
        </span>
      </button>
      {validationError ? <FormError message={validationError} /> : null}
    </div>
  );
};
