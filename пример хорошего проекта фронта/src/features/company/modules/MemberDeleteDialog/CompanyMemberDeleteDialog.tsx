import { useCallback, useState } from 'react';

import { useTranslation } from 'react-i18next';

import { useCurrentUser } from '@/features/auth';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/ui';

import {
  useCompanyPageFlowStore,
} from '../../model/store/use-company-page-flow-store';
import { useCompanyMemberService } from '../../model/api/company-member.service';

/**
 * Отображает confirm-dialog удаления участника компании.
 * Компонент сам читает delete-flow из feature store и mutation слоя.
 * @returns Диалог подтверждения удаления участника.
 */
export const CompanyMemberDeleteDialog = () => {
  const { t } = useTranslation('company');
  const { user } = useCurrentUser();
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string | null>(null);

  const pendingDeleteMember = useCompanyPageFlowStore((state) => state.pendingDeleteMember);
  const clearPendingDeleteMember = useCompanyPageFlowStore((state) => state.clearPendingDeleteMember);
  const { deleteMember, isDeletingMember } = useCompanyMemberService();

  const companyId = user?.company_id ?? null;
  const isOpen = Boolean(pendingDeleteMember);

  const handleConfirm = useCallback(async () => {
    if (!companyId || !pendingDeleteMember) {
      return;
    }

    setDeleteErrorMessage(null);

    try {
      await deleteMember({ companyId, memberId: pendingDeleteMember.id });
      clearPendingDeleteMember();
    } catch (error) {
      setDeleteErrorMessage(
        formatApiErrorMessage(parseApiError(error).detail) ??
          (error instanceof Error && error.message ? error.message : t('errors.member_delete_failed')),
      );
    }
  }, [clearPendingDeleteMember, companyId, deleteMember, pendingDeleteMember, t]);

  const handleCancel = useCallback(() => {
    setDeleteErrorMessage(null);
    clearPendingDeleteMember();
  }, [clearPendingDeleteMember]);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isDeletingMember) {
          handleCancel();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="md:w-[537px] gap-9 overflow-hidden rounded-[20px] bg-fill-primary md:p-10 outline outline-fill-tertiary -outline-offset-1"
      >
        <div className="flex flex-col items-center justify-start gap-9 self-stretch">
          <div className="space-y-2 text-center">
            <DialogTitle className="self-stretch font-semibold text-2xl text-text-quaternary leading-8">
              {t('member_delete.title')}
            </DialogTitle>
            <DialogDescription className="text-sm text-text-secondary">
              {t('member_delete.description', {
                name: pendingDeleteMember?.full_name ? `«${pendingDeleteMember.full_name}»` : '',
              })}
            </DialogDescription>
            {deleteErrorMessage ? <p className="text-sm text-danger">{deleteErrorMessage}</p> : null}
          </div>
          <div className="inline-flex items-center justify-center gap-2.5">
            <Button
              onClick={() => {
                void handleConfirm();
              }}
              className="w-28 overflow-hidden rounded-lg bg-primary px-5 py-2.5"
              disabled={isDeletingMember}
            >
              <span className="text-md uppercase leading-6 text-on-primary">
                {isDeletingMember ? t('member_delete.processing') : t('member_delete.confirm')}
              </span>
            </Button>
            <Button
              onClick={handleCancel}
              className="w-28 overflow-hidden rounded-lg bg-button-secondary px-5 py-2.5 hover:bg-button-secondary-hover"
              disabled={isDeletingMember}
            >
              <span className="text-md uppercase leading-6 text-text-tertiary">
                {t('member_delete.cancel')}
              </span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default CompanyMemberDeleteDialog;
