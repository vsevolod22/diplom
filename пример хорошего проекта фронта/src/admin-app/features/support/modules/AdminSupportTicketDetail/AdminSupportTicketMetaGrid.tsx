import { formatAdminAppDateTime } from '../../../../shared/lib/format-date-time';
import {
  ADMIN_APP_SUPPORT_OWNER_LABELS,
  ADMIN_APP_SUPPORT_STATUS_LABELS,
  type AdminAppSupportTicket,
} from '../../model/form/schema';

interface AdminSupportTicketMetaGridProps {
  ticket: AdminAppSupportTicket;
}

export const AdminSupportTicketMetaGrid = ({ ticket }: AdminSupportTicketMetaGridProps) => {
  return (
    <section className="rounded-2xl border border-fill-quaternary/70 bg-background-secondary px-4 py-3">
      <div className="grid gap-3 text-sm text-text-secondary sm:grid-cols-4">
        <div>
          <div className="text-xs uppercase tracking-[0.14em]">Статус</div>
          <div className="mt-1 font-medium text-text-quaternary">
            {ADMIN_APP_SUPPORT_STATUS_LABELS[ticket.status]}
          </div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-[0.14em]">Команда поддержки</div>
          <div className="mt-1 font-medium text-text-quaternary">
            {ADMIN_APP_SUPPORT_OWNER_LABELS[ticket.owner_key ?? 'unassigned']}
          </div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-[0.14em]">Создано</div>
          <div className="mt-1 font-medium text-text-quaternary">
            {formatAdminAppDateTime(ticket.created_at)}
          </div>
        </div>
        <div>
          <div className="text-xs uppercase tracking-[0.14em]">Обновлено</div>
          <div className="mt-1 font-medium text-text-quaternary">
            {formatAdminAppDateTime(ticket.updated_at)}
          </div>
        </div>
      </div>
    </section>
  );
};
