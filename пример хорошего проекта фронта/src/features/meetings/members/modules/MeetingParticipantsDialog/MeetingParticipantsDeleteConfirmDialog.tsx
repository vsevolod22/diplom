import { Button, Dialog, DialogContent } from '@/shared/ui';
import type { MeetingParticipantDeleteModel } from './MeetingParticipantsDialog';

interface MeetingParticipantsDeleteConfirmDialogProps {
  pendingDelete: MeetingParticipantDeleteModel | null;
  pendingDeleteDisplayName: string;
  isDeleting: boolean;
  confirmLabel: string;
  cancelLabel: string;
  title: string;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
  onOpenChange: (open: boolean) => void;
}

export const MeetingParticipantsDeleteConfirmDialog = ({
  pendingDelete,
  isDeleting,
  confirmLabel,
  cancelLabel,
  title,
  onConfirm,
  onCancel,
  onOpenChange,
}: MeetingParticipantsDeleteConfirmDialogProps) => {
  return (
    <Dialog open={Boolean(pendingDelete)} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[537px] gap-9 overflow-hidden rounded-[20px] bg-fill-primary p-10 outline outline-1 outline-fill-tertiary outline-offset-[-1px]"
      >
        <div className="flex flex-col items-center justify-start gap-9 self-stretch">
          <div className="self-stretch text-center font-semibold text-2xl text-text-quaternary leading-8">
            {title}
          </div>
          <div className="inline-flex items-center justify-center gap-2.5">
            <Button
              onClick={onConfirm}
              className="w-24 overflow-hidden rounded-lg bg-primary px-5 py-2.5"
              disabled={isDeleting}
            >
              <span className="text-md text-on-primary uppercase leading-6">{confirmLabel}</span>
            </Button>
            <Button
              onClick={onCancel}
              className="w-24 overflow-hidden rounded-lg bg-button-secondary px-5 py-2.5 hover:bg-button-secondary-hover"
              disabled={isDeleting}
            >
              <span className="text-md text-text-tertiary uppercase leading-6">{cancelLabel}</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
