import { X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';

import { useDeleteMeeting } from '@/features/meetings/core';
import { CreateProjectDialog } from '@/features/projects';
import { useIsMobile } from '@/shared/hooks';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
  Separator,
  UnsavedChangesDialog,
} from '@/shared/ui';
import { cn } from '@/shared/utils';

import { useMeetingSettingsDialogModel } from '../../model/hooks/use-meeting-settings-dialog-model';
import { MeetingSettingsDialogBody } from './MeetingSettingsDialogBody';

export interface MeetingSettingsDialogProps {
  meetingId: string | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  trigger?: ReactNode;
  className?: string;
}

/**
 * Диалог настроек встречи (desktop + mobile).
 * Поддерживает удаление встречи и редактирование базовых полей.
 */
export const MeetingSettingsDialog = ({
  meetingId,
  open: controlledOpen,
  onOpenChange,
  onClose,
  trigger,
  className,
}: MeetingSettingsDialogProps) => {
  const { t } = useTranslation('meetings');
  const navigate = useNavigate();
  const { id: routeMeetingId } = useParams();
  const isMobile = useIsMobile();
  const [internalOpen, setInternalOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = controlledOpen ?? internalOpen;
  const { deleteMeetingAsync, isPending: isDeleting } = useDeleteMeeting();
  const shouldNavigateBack = Boolean(meetingId && routeMeetingId === meetingId);

  const requestClose = () => {
    if (!isControlled) {
      setInternalOpen(false);
    }
    onOpenChange?.(false);
    onClose?.();
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      requestClose();
      return;
    }
    if (!isControlled) {
      setInternalOpen(true);
    }
    onOpenChange?.(true);
  };

  const {
    headingTitle,
    handleClose,
    meetingBasicInfoProps,
    meetingFormActionsProps,
    submitErrorMessage,
    createProjectDialogProps,
    isMeetingLoading,
    isMeetingNotFound,
    canEdit,
    showProjectField,
  } = useMeetingSettingsDialogModel({
    meetingId,
    open,
    onClose: requestClose,
  });
  const disabledReason = !canEdit ? t('view.settings.only_creator_can_edit') : undefined;

  const isProjectListLoading =
    Boolean(meetingBasicInfoProps.isProjectsLoading) && meetingBasicInfoProps.projects.length === 0;

  const shouldShowSkeleton = open && !isMeetingNotFound && (isMeetingLoading || isProjectListLoading);

  const errorMessage = submitErrorMessage
    ? t(submitErrorMessage, { defaultValue: submitErrorMessage })
    : undefined;

  const body = (
    <MeetingSettingsDialogBody
      isMeetingNotFound={isMeetingNotFound}
      shouldShowSkeleton={shouldShowSkeleton}
      handleClose={handleClose}
      meetingBasicInfoProps={meetingBasicInfoProps}
      meetingFormActionsProps={meetingFormActionsProps}
      canEdit={canEdit}
      showProjectField={showProjectField}
      isDeleting={isDeleting}
      canDelete={Boolean(meetingId) && canEdit}
      disabledReason={disabledReason}
      errorMessage={errorMessage}
      onRequestDelete={() => setIsDeleteDialogOpen(true)}
      notFoundTitle={t('view.not_found.title')}
      closeLabel={t('global:common.close')}
      deleteLabel={t('actions.delete')}
    />
  );

  const handleDeleteConfirm = () => {
    if (!meetingId || !canEdit) {
      setIsDeleteDialogOpen(false);
      return;
    }
    void deleteMeetingAsync(meetingId)
      .then(() => {
        setIsDeleteDialogOpen(false);
        requestClose();
        if (shouldNavigateBack) {
          navigate('/meetings');
        }
      })
      .catch(() => setIsDeleteDialogOpen(false));
  };

  const content = isMobile ? (
    <Drawer open={open} onOpenChange={handleOpenChange}>
      {trigger ? <DrawerTrigger asChild>{trigger}</DrawerTrigger> : null}
      <DrawerContent className="border border-transparent bg-background">
        <DrawerHeader className="flex flex-row items-center justify-between rounded-t-3xl">
          <DrawerTitle className="font-semibold text-lg">{headingTitle}</DrawerTitle>
          <DrawerClose asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => handleOpenChange(false)}
              className="size-6 text-text-tertiary"
            >
              <X className="size-5" />
            </Button>
          </DrawerClose>
        </DrawerHeader>
        <Separator />
        <div className="px-5 py-4">{body}</div>
        <DrawerFooter className="px-5 pb-6" />
      </DrawerContent>
    </Drawer>
  ) : (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent
        showCloseButton
        className={cn(
          'max-w-3xl space-y-8 rounded-3xl border border-fill-quaternary bg-fill-primary px-8 py-8',
          className,
        )}
      >
        <DialogHeader className="space-y-2 text-left">
          <DialogTitle className="font-semibold text-3xl text-text-quaternary leading-9">
            {headingTitle}
          </DialogTitle>
        </DialogHeader>
        {body}
        <DialogFooter className="mb-0" />
      </DialogContent>
    </Dialog>
  );

  return (
    <>
      {content}
      <CreateProjectDialog {...createProjectDialogProps} />
      <UnsavedChangesDialog
        open={isDeleteDialogOpen}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setIsDeleteDialogOpen(false)}
        isProcessing={isDeleting}
        title={t('delete_dialog.title')}
        confirmLabel={t('delete_dialog.confirm')}
        processingLabel={t('delete_dialog.processing')}
        cancelLabel={t('delete_dialog.cancel')}
      />
    </>
  );
};
