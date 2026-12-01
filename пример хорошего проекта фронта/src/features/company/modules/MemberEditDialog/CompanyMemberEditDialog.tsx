import { useEffect } from 'react';
import { FormProvider, useFormState } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { useCurrentUser } from '@/features/auth';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import {
  companyMemberFormDefaultValues,
  useCompanyMemberForm,
} from '../../model/form/company-member-form';
import { CompanyMemberFormFields } from '../../ui/CompanyMemberFormFields';
import { CompanyMemberFormShell } from '../../ui/CompanyMemberFormShell';
import { useCompanyPageFlowStore } from '../../model/store/use-company-page-flow-store';
import { useCompanyMemberService } from '../../model/api/company-member.service';
import { useIsMobile } from '@/shared/hooks';
import { setFormRootServerError } from '@/shared/utils';
import type { CompanyMember } from '../../model/types/company';

interface CompanyMemberEditDialogProps {
  companyId?: string;
  selectedMember?: CompanyMember | null;
}

/**
 * Отображает smart-форму редактирования участника компании в диалоге или выдвижной панели.
 * @returns Адаптивную форму редактирования участника компании.
 */
export const CompanyMemberEditDialog = ({
  companyId,
  selectedMember = null,
}: CompanyMemberEditDialogProps) => {
  const { t } = useTranslation('company');
  const { user } = useCurrentUser();
  const isMobile = useIsMobile();
  const { updateMember, isUpdatingMember } = useCompanyMemberService();

  const open = useCompanyPageFlowStore((state) => state.isMemberDialogOpen);
  const editingMemberId = useCompanyPageFlowStore((state) => state.editingMemberId);
  const onOpenChange = useCompanyPageFlowStore((state) => state.setMemberDialogOpen);
  const closeMemberDialog = useCompanyPageFlowStore((state) => state.closeMemberDialog);

  const isEditingCurrentUser = Boolean(user?.id && selectedMember?.id && user.id === selectedMember.id);
  const { email, full_name, spec, role } = selectedMember ?? companyMemberFormDefaultValues;

  const form = useCompanyMemberForm({
    defaultValues: companyMemberFormDefaultValues,
  });
  const { reset, clearErrors, setError, control } = form;

  useEffect(() => {
    if (!open) {
      return;
    }

    reset(
      { email, full_name, spec, role },
      {
        keepDirtyValues: true,
      },
    );
  }, [email, full_name, open, reset, role, spec]);

  const submit = form.handleSubmit(async (values) => {
    if (!companyId || !editingMemberId || !selectedMember) {
      return;
    }

    clearErrors();

    try {
      await updateMember({
        companyId,
        memberId: editingMemberId,
        role: isEditingCurrentUser ? selectedMember.role : values.role,
        spec: values.spec,
      });
      closeMemberDialog();
    } catch (error) {
      setFormRootServerError({
        setError,
        message:
          formatApiErrorMessage(parseApiError(error).detail) ??
          (error instanceof Error && error.message ? error.message : 'errors.member_update_failed'),
      });
    }
  });

  const { isSubmitting: isFormSubmitting } = useFormState({
    control,
  });
  const canSubmit = Boolean(companyId && editingMemberId && selectedMember);
  const isBusy = isFormSubmitting || isUpdatingMember;

  return (
    <FormProvider {...form}>
      <CompanyMemberFormShell
        open={open}
        isMobile={isMobile}
        title={t('member_edit.title')}
        submitLabel={isBusy ? t('actions.saving') : t('actions.save')}
        isSubmitDisabled={isBusy || !canSubmit}
        isBusy={isBusy}
        onOpenChange={onOpenChange}
        onSubmit={submit}
      >
        <CompanyMemberFormFields
          disabled={isBusy || !selectedMember}
          readOnlyIdentity
          roleDisabled={isEditingCurrentUser}
        />
      </CompanyMemberFormShell>
    </FormProvider>
  );
};

export default CompanyMemberEditDialog;
