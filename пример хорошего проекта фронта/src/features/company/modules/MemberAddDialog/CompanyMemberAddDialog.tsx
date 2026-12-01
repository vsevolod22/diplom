import { FormProvider, useFormState } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { useIsMobile } from '@/shared/hooks/useMobile/useMobile';

import { useCompanyMemberForm } from '../../model/form/company-member-form';
import { CompanyMemberFormFields } from '../../ui/CompanyMemberFormFields';
import { CompanyMemberFormShell } from '../../ui/CompanyMemberFormShell';
import { useCompanyMemberAddSubmit } from './use-company-member-add-submit';
import { useCompanyPageFlowStore } from '../../model/store/use-company-page-flow-store';
import { useCompanyMemberService } from '../../model/api/company-member.service';

interface CompanyMemberAddDialogProps {
  companyId?: string;
  currentUserEmail?: string | null;
}

/**
 * Отображает smart-форму добавления участника компании и управляет open-state через feature store.
 * @returns Адаптивный диалог добавления участника компании.
 */
export const CompanyMemberAddDialog = ({
  companyId,
  currentUserEmail = null,
}: CompanyMemberAddDialogProps) => {
  const { t } = useTranslation('company');
  const isMobile = useIsMobile();

  const open = useCompanyPageFlowStore((state) => state.isAddMemberDialogOpen);
  const setAddMemberDialogOpen = useCompanyPageFlowStore((state) => state.setAddMemberDialogOpen);

  const { addMember, isAddingMember } = useCompanyMemberService();

  const form = useCompanyMemberForm();
  const { reset } = form;

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isAddingMember) {
      return;
    }

    if (!nextOpen) {
      reset();
    }
    setAddMemberDialogOpen(nextOpen);
  };

  const submit = useCompanyMemberAddSubmit({
    addMember,
    companyId,
    currentUserEmail,
    form,
    onOpenChange: handleOpenChange,
  });

  const { isSubmitting: isFormSubmitting } = useFormState({ control: form.control });
  const isBusy = isFormSubmitting || isAddingMember;

  return (
    <FormProvider {...form}>
      <CompanyMemberFormShell
        open={open}
        isMobile={isMobile}
        title={t('member_add.title')}
        submitLabel={isBusy ? t('actions.saving') : t('actions.save')}
        isSubmitDisabled={isBusy || !companyId}
        isBusy={isBusy}
        onOpenChange={handleOpenChange}
        onSubmit={submit}
      >
        <CompanyMemberFormFields disabled={isBusy} />
      </CompanyMemberFormShell>
    </FormProvider>
  );
};

export default CompanyMemberAddDialog;
