import type { ChangeEvent } from 'react';
import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import { FormError, Input, Textarea } from '@/shared/ui';
import type { AdminAppCompanyCreateFormValues } from '../../model/form/schema';
import { AdminCompanyLogoPicker } from '../../ui/AdminCompanyLogoPicker';

interface AdminCompanyCreateFormFieldsProps {
  errors: FieldErrors<AdminAppCompanyCreateFormValues>;
  isBusy: boolean;
  isLogoUploading: boolean;
  logoInitials: string;
  logoPreviewUrl: string | null;
  logoValidationError: string | null;
  onLogoChange: (event: ChangeEvent<HTMLInputElement>) => void;
  register: UseFormRegister<AdminAppCompanyCreateFormValues>;
}

export const AdminCompanyCreateFormFields = ({
  errors,
  isBusy,
  isLogoUploading,
  logoInitials,
  logoPreviewUrl,
  logoValidationError,
  onLogoChange,
  register,
}: AdminCompanyCreateFormFieldsProps) => {
  return (
    <>
      <section className="rounded-2xl border border-fill-quaternary/70 bg-fill-secondary/35 p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:gap-6">
          <div className="shrink-0 space-y-3">
            <h3 className="text-base font-semibold text-text-quaternary">Логотип компании</h3>
            <AdminCompanyLogoPicker
              alt="Логотип компании"
              avatarClassName="rounded-[1.1rem]"
              disabled={isBusy}
              fallbackClassName="rounded-[1.1rem] text-lg"
              imageUrl={logoPreviewUrl}
              initials={logoInitials}
              isLoading={isLogoUploading}
              onFileChange={onLogoChange}
              validationError={logoValidationError}
            />
          </div>
          <div className="grid flex-1 gap-4 sm:grid-cols-2 sm:gap-5">
            <section className="flex flex-col gap-2 sm:col-span-2">
              <label
                htmlFor="admin-app-company-create-title"
                className="text-sm font-medium text-text-quaternary"
              >
                Название компании
              </label>
              <Input id="admin-app-company-create-title" disabled={isBusy} {...register('title')} />
              <FormError message={errors.title?.message} />
            </section>
            <section className="flex flex-col gap-2 sm:col-span-2">
              <label
                htmlFor="admin-app-company-create-email"
                className="text-sm font-medium text-text-quaternary"
              >
                Email первого пользователя
              </label>
              <Input
                id="admin-app-company-create-email"
                type="email"
                autoComplete="email"
                placeholder="name@company.com"
                disabled={isBusy}
                {...register('email')}
              />
              <p className="text-xs leading-5 text-text-secondary">
                Сейчас это обязательное поле: API создаёт компанию вместе с первым пользователем.
              </p>
              <FormError message={errors.email?.message} />
            </section>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-fill-quaternary/70 bg-fill-secondary/35 p-5 sm:p-6">
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-2">
            <label
              htmlFor="admin-app-company-create-desc"
              className="text-base font-semibold text-text-quaternary"
            >
              Описание
            </label>
            <Textarea id="admin-app-company-create-desc" rows={6} disabled={isBusy} {...register('desc')} />
            <FormError message={errors.desc?.message} />
          </section>
        </div>
      </section>
    </>
  );
};
