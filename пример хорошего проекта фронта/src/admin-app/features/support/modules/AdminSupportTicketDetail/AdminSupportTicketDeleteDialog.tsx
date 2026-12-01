import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/ui';
import { useAdminSupportTicketService } from '../../model/api/support-ticket.service';
import type { AdminAppSupportTicket } from '../../model/form/schema';

interface AdminSupportTicketDeleteDialogProps {
  onDeleted: (ticketId: number) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  ticket: AdminAppSupportTicket | null;
}

export const AdminSupportTicketDeleteDialog = ({
  onDeleted,
  onOpenChange,
  open,
  ticket,
}: AdminSupportTicketDeleteDialogProps) => {
  const { deleteTicket, deleteTicketErrorMessage, isDeletingTicket, resetDeleteTicket } =
    useAdminSupportTicketService();
  const ticketTitle = ticket ? ticket.name?.trim() || `Обращение #${ticket.id}` : 'обращение';

  const handleCancel = () => {
    if (isDeletingTicket) {
      return;
    }

    resetDeleteTicket();
    onOpenChange(false);
  };

  const handleDelete = async () => {
    if (!ticket) {
      return;
    }

    try {
      await deleteTicket(ticket.id);
      resetDeleteTicket();
      onDeleted(ticket.id);
    } catch {
      // Ошибка отображается через deleteTicketErrorMessage.
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          handleCancel();
        }
      }}
    >
      <DialogContent className="max-w-[28rem]">
        <div className="space-y-5">
          <header className="space-y-2">
            <DialogTitle>Удалить обращение?</DialogTitle>
            <DialogDescription>
              {ticketTitle} будет удалено из очереди обращений. Это действие нельзя отменить.
            </DialogDescription>
          </header>

          {deleteTicketErrorMessage ? (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
              {deleteTicketErrorMessage}
            </div>
          ) : null}

          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={handleCancel} disabled={isDeletingTicket}>
              Отмена
            </Button>
            <Button type="button" variant="destructive" onClick={handleDelete} disabled={isDeletingTicket}>
              {isDeletingTicket ? 'Удаляем…' : 'Удалить'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
