import { FormProvider, useFormState } from 'react-hook-form';
import { useCallback, useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
} from '@/shared/ui';
import { useCompanyMemberForm } from '@/features/company/model/form/company-member-form';
import { useCompanyMemberAddSubmit } from '@/features/company/modules/MemberAddDialog/use-company-member-add-submit';
import { CompanyMemberFormShell } from '@/features/company/ui/CompanyMemberFormShell';
import { CompanyMemberFormFields } from '@/features/company/ui/CompanyMemberFormFields';
import { AdminParticipantsManager } from '../../../../shared/ui/AdminParticipantsManager';
import { AdminNotice } from '../../../../shared/ui/AdminNotice';
import type { AdminParticipantSuggestion } from '../../../../shared/ui/admin-participants.types';
import { useAdminAppCompanyParticipantsAdapter } from '../../model/api/use-admin-app-company-participants-adapter';
import {
  selectAdminCompanyParticipantRemovalActions,
  selectAdminCompanyPendingParticipantRemoval,
} from '../../model/store/admin-company-details-flow.selectors';
import { useAdminCompanyDetailsFlowStore } from '../../model/store/use-admin-company-details-flow-store';
import { AdminCompanyParticipantsImportDialog } from './AdminCompanyParticipantsImportDialog';

interface AdminCompanyParticipantsManagerProps {
  companyId: string;
}

interface AdminCompanyParticipantsHeaderActionProps {
  companyId: string;
}

const AdminCompanyParticipantsHeaderAction = ({ companyId }: AdminCompanyParticipantsHeaderActionProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const form = useCompanyMemberForm();
  const { reset } = form;
  const { addParticipantByEmailAndRole, canManageParticipants, isAdding, user } =
    useAdminAppCompanyParticipantsAdapter(companyId);
  const { isSubmitting } = useFormState({ control: form.control });
  const isBusy = isSubmitting || isAdding;

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isBusy) {
      return;
    }

    if (!nextOpen) {
      reset();
    }

    setIsOpen(nextOpen);
  };

  const handleSubmit = useCompanyMemberAddSubmit({
    addMember: async ({ email, role }) => {
      await addParticipantByEmailAndRole({ email, role });
    },
    companyId,
    currentUserEmail: user?.email ?? null,
    form,
    onOpenChange: handleOpenChange,
  });

  if (!canManageParticipants) {
    return null;
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" onClick={() => setIsImportOpen(true)}>
          Загрузить файл
        </Button>
        <Button type="button" onClick={() => setIsOpen(true)} className="bg-primary hover:bg-primary-hover">
          Добавить участника
        </Button>
      </div>

      <FormProvider {...form}>
        <CompanyMemberFormShell
          open={isOpen}
          isMobile={false}
          title="Добавить участника"
          submitLabel={isBusy ? 'Сохранение...' : 'Сохранить'}
          isSubmitDisabled={isBusy || !companyId}
          isBusy={isBusy}
          onOpenChange={handleOpenChange}
          onSubmit={handleSubmit}
        >
          <CompanyMemberFormFields disabled={isBusy} />
        </CompanyMemberFormShell>
      </FormProvider>

      <AdminCompanyParticipantsImportDialog
        companyId={companyId}
        open={isImportOpen}
        onOpenChange={setIsImportOpen}
      />
    </>
  );
};

export const AdminCompanyParticipantsManager = ({ companyId }: AdminCompanyParticipantsManagerProps) => {
  const [dialogParticipantName, setDialogParticipantName] = useState<string | null>(null);
  const { pendingDeleteParticipant, pendingRemoveParticipantId } = useAdminCompanyDetailsFlowStore(
    useShallow(selectAdminCompanyPendingParticipantRemoval),
  );
  const { clearParticipantRemoval, clearPendingRemoveParticipantId, requestParticipantRemoval, reset } =
    useAdminCompanyDetailsFlowStore(useShallow(selectAdminCompanyParticipantRemovalActions));
  const {
    addParticipant,
    canManageParticipants,
    currentUserId,
    errorMessage,
    isAdding,
    isDeleting,
    isLoading,
    isRemoveDisabled,
    participants,
    removeParticipant,
    searchParticipants,
  } = useAdminAppCompanyParticipantsAdapter(companyId);

  useEffect(() => {
    reset();

    return () => {
      reset();
    };
  }, [companyId, reset]);

  useEffect(() => {
    if (pendingDeleteParticipant?.displayName) {
      setDialogParticipantName(pendingDeleteParticipant.displayName);
    }
  }, [pendingDeleteParticipant]);

  const handleAddParticipant = useCallback(
    async (candidate: AdminParticipantSuggestion) => {
      if (!canManageParticipants) {
        return;
      }

      await addParticipant(candidate);
    },
    [addParticipant, canManageParticipants],
  );

  const handleRemoveParticipant = useCallback(
    (participantId: string) => {
      const participant = participants.find((item) => item.id === participantId);
      const displayName = participant?.name ?? participant?.email ?? '—';

      requestParticipantRemoval({
        participantId,
        displayName,
      });
    },
    [participants, requestParticipantRemoval],
  );

  const confirmRemoveParticipant = useCallback(async () => {
    if (!pendingDeleteParticipant) {
      return;
    }

    const deletingParticipantId = pendingDeleteParticipant.participantId;
    clearParticipantRemoval();

    try {
      await removeParticipant(deletingParticipantId);
    } finally {
      if (pendingRemoveParticipantId === deletingParticipantId) {
        clearPendingRemoveParticipantId();
      }
    }
  }, [
    clearParticipantRemoval,
    clearPendingRemoveParticipantId,
    pendingDeleteParticipant,
    pendingRemoveParticipantId,
    removeParticipant,
  ]);

  return (
    <div className="space-y-3">
      {errorMessage ? <AdminNotice tone="warning">{errorMessage}</AdminNotice> : null}

      <AdminParticipantsManager
        className="gap-5"
        participants={participants}
        currentUserId={currentUserId}
        isLoading={isLoading}
        isToolbarLoading={isLoading}
        searchPlaceholder="Поиск по email или имени участника"
        onSearch={searchParticipants}
        onAddParticipant={handleAddParticipant}
        onRemoveParticipant={async (participantId) => {
          handleRemoveParticipant(participantId);
        }}
        isRemoveDisabled={isRemoveDisabled}
        showRemoveAction={canManageParticipants}
        hideToolbar={!canManageParticipants}
        isAddingParticipant={isAdding}
        pendingRemoveParticipantId={pendingRemoveParticipantId}
      />

      <AlertDialog
        open={Boolean(pendingDeleteParticipant)}
        onOpenChange={(open) => {
          if (!open) {
            setDialogParticipantName(pendingDeleteParticipant?.displayName ?? dialogParticipantName);
            clearParticipantRemoval();

            if (!isDeleting) {
              clearPendingRemoveParticipantId();
            }
          }
        }}
      >
        <AlertDialogContent className="max-w-[35rem] rounded-[1.75rem] px-6 py-8 sm:px-10 sm:py-8">
          <AlertDialogHeader className="justify-center text-center sm:flex-col sm:items-center sm:justify-center sm:gap-0">
            <AlertDialogTitle className="text-center font-semibold text-2xl leading-tight sm:text-[2.25rem] sm:leading-[1.05]">
              Удалить участника {dialogParticipantName ?? '—'}?
            </AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-8 flex-row justify-center gap-3 sm:mt-10 sm:justify-center">
            <AlertDialogAction
              className="h-10 min-w-24 rounded-xl px-8 font-bold uppercase"
              onClick={() => {
                void confirmRemoveParticipant();
              }}
            >
              Да
            </AlertDialogAction>
            <AlertDialogCancel className="mt-0 h-10 min-w-24 rounded-xl border-0 bg-button-secondary px-8 font-bold uppercase hover:bg-button-secondary-hover">
              Отмена
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export { AdminCompanyParticipantsHeaderAction };
