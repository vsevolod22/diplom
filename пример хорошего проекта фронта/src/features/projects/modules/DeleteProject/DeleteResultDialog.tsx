import { Button, Dialog, DialogContent, DialogTitle, UnsavedChangesDialog } from '@/shared/ui';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';
import { useTranslation } from 'react-i18next';
import type { DeleteResultType } from './types/delete-project-dialog.types';

interface DeleteResultDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: DeleteResultType;
  projectName?: string;
  onAccept?: () => void;
}

interface ProjectSettingsDialogModalStackProps {
  isDeleteDialogOpen: boolean;
  setIsDeleteDialogOpen: (open: boolean) => void;
  handleConfirmDelete: () => Promise<void>;
  isDeletePending: boolean;
  isDeleteResultOpen: boolean;
  setIsDeleteResultOpen: (open: boolean) => void;
  deleteResultType: DeleteResultType;
  projectName?: string;
  handleDeleteResultAccept: () => void;
  isUnsavedDialogOpen: boolean;
  handleUnsavedSave: () => Promise<void>;
  handleUnsavedDiscard: () => void;
  isAboutTabSaving: boolean;
}

/**
 * Показывает результат попытки удаления проекта и закрывает модальное окно по подтверждению.
 * @returns JSX диалога с сообщением об успехе или ошибке удаления.
 */
export const DeleteResultDialog = ({
  open,
  onOpenChange,
  type,
  projectName,
  onAccept,
}: DeleteResultDialogProps) => {
  const { t } = useTranslation('project');

  if (!type) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[537px] overflow-hidden rounded-[20px] bg-fill-primary p-10 outline outline-1 outline-fill-tertiary outline-offset-[-1px]"
      >
        <div className="flex flex-col items-center gap-8 self-stretch">
          <DialogTitle className="self-stretch text-center font-inter text-3xl font-semibold leading-8 text-text-quaternary">
            {type === 'error' ? t('delete.result.error') : t('delete.result.success', { name: projectName })}
          </DialogTitle>
          <Button
            onClick={() => {
              onAccept?.();
              onOpenChange(false);
            }}
            className="w-24 overflow-hidden rounded-lg bg-primary px-5 py-2.5"
          >
            <span className="font-inter text-lg font-semibold uppercase leading-6 text-on-primary">
              {t('delete.result.ok')}
            </span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

/**
 * Собирает стек модальных окон настроек проекта: удаление, результат и несохранённые изменения.
 * @returns JSX набора диалогов, связанных с настройками проекта.
 */
export const ProjectSettingsDialogModalStack = ({
  isDeleteDialogOpen,
  setIsDeleteDialogOpen,
  handleConfirmDelete,
  isDeletePending,
  isDeleteResultOpen,
  setIsDeleteResultOpen,
  deleteResultType,
  projectName,
  handleDeleteResultAccept,
  isUnsavedDialogOpen,
  handleUnsavedSave,
  handleUnsavedDiscard,
  isAboutTabSaving,
}: ProjectSettingsDialogModalStackProps) => {
  return (
    <>
      <ConfirmDeleteDialog
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        onConfirm={handleConfirmDelete}
        projectName={projectName}
        isPending={isDeletePending}
      />
      <DeleteResultDialog
        open={isDeleteResultOpen}
        onOpenChange={setIsDeleteResultOpen}
        type={deleteResultType}
        projectName={projectName}
        onAccept={handleDeleteResultAccept}
      />
      <UnsavedChangesDialog
        open={isUnsavedDialogOpen}
        onConfirm={handleUnsavedSave}
        onCancel={handleUnsavedDiscard}
        isProcessing={isAboutTabSaving}
      />
    </>
  );
};
