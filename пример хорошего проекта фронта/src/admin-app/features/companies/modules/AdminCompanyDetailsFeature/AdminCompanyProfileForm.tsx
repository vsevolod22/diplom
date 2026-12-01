import type { CompanyDTO } from '@/shared/api/kubb';
import { Input, InputGroupAddon, Label, Textarea } from '@/shared/ui';
import { cn } from '@/shared/utils';
import type { ChangeEvent } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import type { AdminAppCompanyModalFormValues } from '../../model/form/schema';
import { AdminCompanyDangerZone } from './AdminCompanyDangerZone';
import { AdminCompanyFieldActionButtons } from './AdminCompanyFieldActionButtons';
import { AdminCompanyProfileSummary } from './AdminCompanyProfileSummary';

interface AdminCompanyProfileFormProps {
  company: CompanyDTO;
  deleteErrorMessage?: string;
  form: UseFormReturn<AdminAppCompanyModalFormValues>;
  isDeletePending: boolean;
  isPageBusy: boolean;
  isUpdatePending: boolean;
  profileStatusBadgeClassName: string;
  profileStatusLabel: string;
  onDelete: () => void | Promise<void>;
  onLogoUpload: (event: ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  onSubmit: () => void | Promise<void>;
}

export const AdminCompanyProfileForm = ({
  company,
  deleteErrorMessage,
  form,
  isDeletePending,
  isPageBusy,
  isUpdatePending,
  profileStatusBadgeClassName,
  profileStatusLabel,
  onDelete,
  onLogoUpload,
  onSubmit,
}: AdminCompanyProfileFormProps) => {
  const {
    formState: { dirtyFields, errors },
    register,
    resetField,
  } = form;

  return (
    <div className="flex flex-col gap-8">
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmit();
        }}
      >
        <AdminCompanyProfileSummary
          company={company}
          isLogoUploading={isPageBusy}
          isPageBusy={isPageBusy}
          onLogoUpload={onLogoUpload}
          statusBadgeClassName={profileStatusBadgeClassName}
          statusLabel={profileStatusLabel}
        />

        <div className="flex flex-1 flex-col items-start justify-start gap-5 self-stretch">
          <div className="flex flex-col items-start justify-start gap-3 self-stretch">
            <div className="inline-flex items-start justify-start gap-3 self-stretch">
              <div className="flex flex-1 items-center justify-start gap-2 py-0.5">
                <div className="flex items-center justify-start gap-1">
                  <Label
                    htmlFor="admin-app-company-title"
                    className="font-inter text-sm font-medium leading-5 text-text-tertiary"
                  >
                    Название компании
                  </Label>
                </div>
              </div>
            </div>
            <Input
              id="admin-app-company-title"
              placeholder="Введите название компании"
              disabled={isPageBusy}
              keepGroupOpacityOnDisabled
              error={errors.title?.message}
              {...register('title')}
            >
              <InputGroupAddon
                align="inline-end"
                className={cn('gap-2 pr-4 invisible', dirtyFields.title && 'visible')}
              >
                <AdminCompanyFieldActionButtons
                  disabled={isPageBusy}
                  isPending={isUpdatePending}
                  onSave={() => {
                    void onSubmit();
                  }}
                  onReset={() => {
                    resetField('title');
                  }}
                />
              </InputGroupAddon>
            </Input>
          </div>

          <div className="flex flex-col items-start justify-start gap-3 self-stretch">
            <div className="inline-flex items-start justify-start gap-3 self-stretch">
              <div className="flex flex-1 items-center justify-start gap-2 py-0.5">
                <div className="flex items-center justify-start gap-1">
                  <Label
                    htmlFor="admin-app-company-desc"
                    className="font-inter text-sm font-medium leading-5 text-text-tertiary"
                  >
                    Описание компании
                  </Label>
                </div>
              </div>
            </div>
            <div className="relative w-full">
              <Textarea
                id="admin-app-company-desc"
                rows={6}
                placeholder="Введите описание компании"
                disabled={isPageBusy}
                className="pr-24"
                {...register('desc')}
              />
              <AdminCompanyFieldActionButtons
                className={cn('absolute top-3 right-3 invisible justify-end', dirtyFields.desc && 'visible')}
                disabled={isPageBusy}
                isPending={isUpdatePending}
                onSave={() => {
                  void onSubmit();
                }}
                onReset={() => {
                  resetField('desc');
                }}
              />
            </div>
          </div>
        </div>
      </form>

      <div className="flex justify-end">
        <AdminCompanyDangerZone
          companyTitle={company.title}
          deleteErrorMessage={deleteErrorMessage}
          isDeletePending={isDeletePending}
          isPageBusy={isPageBusy}
          onDelete={onDelete}
        />
      </div>
    </div>
  );
};
