import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormError,
} from '@/shared/ui';
import { getInitials } from '@/shared/utils';
import { toast } from 'sonner';
import {
  useAdminAppCreateCompanyMutation,
  useAdminAppUpdateCompanyLogoMutation,
} from '../../model/api/mutations';
import {
  adminAppCompanyCreateFormSchema,
  toAdminAppCompanyCreatePayload,
  type AdminAppCompanyCreateFormValues,
} from '../../model/form/schema';
import { AdminCompanyCreateFormFields } from './AdminCompanyCreateFormFields';

interface AdminCompanyCreateModalProps {
  onCreated: (companyId: string) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

const ADMIN_APP_COMPANY_CREATE_DEFAULT_VALUES: AdminAppCompanyCreateFormValues = {
  title: '',
  desc: '',
  email: '',
};

export const AdminCompanyCreateModal = ({ onCreated, onOpenChange, open }: AdminCompanyCreateModalProps) => {
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoValidationError, setLogoValidationError] = useState<string | null>(null);
  const {
    createCompanyAsync,
    errorMessage: createErrorMessage,
    isPending: isCreatePending,
    reset: resetCreateState,
  } = useAdminAppCreateCompanyMutation();
  const {
    errorMessage: logoUploadErrorMessage,
    isPending: isLogoUploading,
    reset: resetLogoUploadState,
    updateCompanyLogoAsync,
  } = useAdminAppUpdateCompanyLogoMutation();
  const form = useForm<AdminAppCompanyCreateFormValues>({
    resolver: zodResolver(adminAppCompanyCreateFormSchema),
    defaultValues: ADMIN_APP_COMPANY_CREATE_DEFAULT_VALUES,
    mode: 'onSubmit',
    reValidateMode: 'onBlur',
  });

  const {
    control,
    formState: { errors },
    handleSubmit,
    register,
    reset,
  } = form;
  const watchedTitle = useWatch({ control, name: 'title' });

  const logoPreviewUrl = useMemo(() => {
    if (!logoFile) {
      return null;
    }

    return URL.createObjectURL(logoFile);
  }, [logoFile]);
  const logoInitials = getInitials(watchedTitle) || 'CO';
  const isBusy = isCreatePending || isLogoUploading;

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) {
        URL.revokeObjectURL(logoPreviewUrl);
      }
    };
  }, [logoPreviewUrl]);

  useEffect(() => {
    if (!open) {
      reset(ADMIN_APP_COMPANY_CREATE_DEFAULT_VALUES);
      resetCreateState();
      resetLogoUploadState();
      setLogoFile(null);
      setLogoValidationError(null);
    }
  }, [open, reset, resetCreateState, resetLogoUploadState]);

  const handleLogoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;

    if (!file) {
      return;
    }

    if (!file.type.startsWith('image/')) {
      setLogoValidationError('Выберите изображение в формате PNG/JPG/GIF/WEBP.');
      event.target.value = '';
      return;
    }

    setLogoValidationError(null);
    setLogoFile(file);
    resetLogoUploadState();
    event.target.value = '';
  };

  const handleCreate = handleSubmit(async (values) => {
    try {
      const createdCompany = await createCompanyAsync(toAdminAppCompanyCreatePayload(values));

      if (logoFile) {
        try {
          await updateCompanyLogoAsync(createdCompany.id, logoFile);
        } catch {
          toast.warning('Компания создана, но логотип не загрузился. Добавьте логотип в карточке компании.');
        }
      }

      reset(ADMIN_APP_COMPANY_CREATE_DEFAULT_VALUES);
      resetCreateState();
      resetLogoUploadState();
      setLogoFile(null);
      setLogoValidationError(null);
      onOpenChange(false);
      onCreated(createdCompany.id);
    } catch {
      // Ошибка отображается через createErrorMessage mutation wrapper.
    }
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          reset(ADMIN_APP_COMPANY_CREATE_DEFAULT_VALUES);
          resetCreateState();
          resetLogoUploadState();
          setLogoFile(null);
          setLogoValidationError(null);
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="flex max-h-[90vh] max-w-3xl flex-col gap-6 overflow-hidden border-fill-quaternary bg-background-secondary p-0">
        <DialogHeader className="flex-col items-start gap-2 p-3 text-left">
          <DialogTitle className="text-3xl leading-8 text-text-quaternary">Создать компанию</DialogTitle>
        </DialogHeader>
        <form className="flex min-h-0 flex-col" onSubmit={handleCreate}>
          <div className="min-h-0 space-y-6 overflow-y-auto">
            <AdminCompanyCreateFormFields
              errors={errors}
              isBusy={isBusy}
              isLogoUploading={isLogoUploading}
              logoInitials={logoInitials}
              logoPreviewUrl={logoPreviewUrl}
              logoValidationError={logoValidationError}
              onLogoChange={handleLogoChange}
              register={register}
            />
            {createErrorMessage ? <FormError message={createErrorMessage} /> : null}
            {logoUploadErrorMessage ? <FormError message={logoUploadErrorMessage} /> : null}
          </div>
          <DialogFooter className="gap-3 border-t border-fill-quaternary/70 px-6 py-5 sm:justify-end sm:px-8">
            <Button type="button" variant="secondary" disabled={isBusy} onClick={() => onOpenChange(false)}>
              Отмена
            </Button>
            <Button type="submit" disabled={isBusy} className="min-w-40">
              {isBusy ? 'Создаём…' : 'Создать компанию'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
