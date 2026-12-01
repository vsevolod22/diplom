import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from '@/shared/ui';
import type { AdminAppSupportTicket } from '../../model/form/schema';
import {
  resolveAdminSupportTicketRequesterEmails,
  resolveAdminSupportTicketRequesterName,
} from '../../model/utils/support-ticket-contacts';
import { AdminSupportTicketAttachments } from './AdminSupportTicketAttachments';
import { AdminSupportTicketComments } from './AdminSupportTicketComments';
import { AdminSupportTicketDetailSection } from './AdminSupportTicketDetailSection';
import { AdminSupportTicketMetaGrid } from './AdminSupportTicketMetaGrid';
import { AdminSupportStatusForm } from './AdminSupportStatusForm';

interface AdminSupportTicketModalProps {
  onDeleteTicket: (ticketId: number) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  ticket: AdminAppSupportTicket | null;
}

export const AdminSupportTicketModal = ({
  onDeleteTicket,
  onOpenChange,
  open,
  ticket,
}: AdminSupportTicketModalProps) => {
  const ticketTitle = ticket ? ticket.name?.trim() || `Обращение #${ticket.id}` : '';
  const ticketCompany = ticket?.company?.trim() || 'Нет данных';
  const ticketDescription =
    ticket?.description?.trim() || ticket?.body?.trim() || 'Описание обращения не передано.';
  const requesterName = ticket ? resolveAdminSupportTicketRequesterName(ticket) : 'Без имени';
  const requesterEmails = ticket
    ? resolveAdminSupportTicketRequesterEmails(ticket)
    : { accountEmail: null, primaryEmail: 'Не указана', secondaryEmail: null, workEmail: null };
  const requesterPosition = ticket?.position?.trim() || 'Не указана';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[58rem] sm:p-7">
        <div className="space-y-5">
          <header className="space-y-1 pr-10">
            <DialogTitle className="text-3xl leading-9">Обращение</DialogTitle>
            <DialogDescription className="sr-only">
              Редактирование обращения выполняется в модалке без перехода на отдельную страницу.
            </DialogDescription>
          </header>

          {!ticket ? (
            <div className="rounded-xl border border-fill-quaternary/70 bg-fill-secondary/70 px-4 py-3 text-sm text-text-secondary">
              Обращение не найдено.
            </div>
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <AdminSupportTicketDetailSection title="Компания">
                  <div className="text-base font-semibold text-text-quaternary">{ticketCompany}</div>
                </AdminSupportTicketDetailSection>

                <AdminSupportTicketDetailSection title="Тема">
                  <div className="text-sm font-medium text-text-quaternary">{ticketTitle}</div>
                </AdminSupportTicketDetailSection>
              </div>

              <AdminSupportTicketDetailSection title="Описание">
                <div className="whitespace-pre-wrap text-sm leading-6 text-text-quaternary">
                  {ticketDescription}
                </div>
              </AdminSupportTicketDetailSection>

              <AdminSupportTicketDetailSection title="Заявитель">
                <div className="grid gap-3 text-sm text-text-quaternary sm:grid-cols-2">
                  <div>
                    <div className="text-xs uppercase tracking-[0.14em] text-text-secondary">Имя</div>
                    <div className="mt-1 font-medium">{requesterName}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-[0.14em] text-text-secondary">Должность</div>
                    <div className="mt-1 font-medium">{requesterPosition}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-[0.14em] text-text-secondary">
                      Рабочая почта
                    </div>
                    <div className="mt-1 font-medium">{requesterEmails.workEmail ?? 'Не указана'}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-[0.14em] text-text-secondary">
                      Почта аккаунта
                    </div>
                    <div className="mt-1 font-medium">{requesterEmails.accountEmail ?? 'Не указана'}</div>
                  </div>
                </div>
              </AdminSupportTicketDetailSection>

              <AdminSupportTicketAttachments attachments={ticket.files} />

              <AdminSupportTicketMetaGrid ticket={ticket} />

              <AdminSupportTicketComments ticket={ticket} />

              <section className="rounded-2xl border border-fill-quaternary/70 bg-background-secondary px-4 py-3">
                <h3 className="text-base font-semibold text-text-quaternary">Редактирование статуса</h3>
                <p className="mt-1 text-sm text-text-secondary">
                  Обновите статус, выберите команду поддержки и оставьте комментарий к следующему шагу.
                </p>
                <div className="mt-4">
                  <AdminSupportStatusForm
                    ticket={ticket}
                    actionsSlot={
                      <Button
                        type="button"
                        variant="destructive"
                        size="md"
                        onClick={() => onDeleteTicket(ticket.id)}
                      >
                        Удалить
                      </Button>
                    }
                  />
                </div>
              </section>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
