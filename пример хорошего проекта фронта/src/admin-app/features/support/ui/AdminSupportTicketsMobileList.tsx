import { Button, Card, Skeleton } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { Calendar, Clock, Trash2 } from 'lucide-react';
import { ADMIN_APP_SUPPORT_STATUS_LABELS, type AdminAppSupportTicket } from '../model/form/schema';
import { formatAdminSupportTicketDateParts } from './admin-support-ticket-date';

interface AdminSupportTicketsMobileListProps {
  emptyStateText: string;
  isLoading: boolean;
  onTicketClick: (ticketId: number) => void;
  onTicketDelete?: (ticketId: number) => void;
  selectedTicketId: number | null;
  tickets: AdminAppSupportTicket[];
}

export const AdminSupportTicketsMobileList = ({
  emptyStateText,
  isLoading,
  onTicketClick,
  onTicketDelete,
  selectedTicketId,
  tickets,
}: AdminSupportTicketsMobileListProps) => {
  if (isLoading) {
    return (
      <div className="flex flex-col gap-2.5">
        {Array.from({ length: 3 }).map((_, index) => (
          <Card
            key={index}
            className="flex flex-col gap-2.5 rounded-lg bg-fill-secondary px-4 py-3.5 outline outline-1 outline-fill-quaternary outline-offset-[-1px]"
          >
            <Skeleton className="h-6 w-32" />
            <div className="flex items-start gap-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-16" />
            </div>
            <Skeleton className="h-6 w-28 rounded-md" />
          </Card>
        ))}
      </div>
    );
  }

  if (tickets.length === 0) {
    return (
      <div className="flex h-24 items-center justify-center rounded-lg bg-fill-secondary px-4">
        <p className="text-center font-medium text-text-secondary">{emptyStateText}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5">
      {tickets.map((ticket) => {
        const { dateLabel, timeLabel } = formatAdminSupportTicketDateParts(ticket.updated_at);
        const isSelected = selectedTicketId === ticket.id;
        const title = ticket.name?.trim() || `Обращение #${ticket.id}`;
        const company = ticket.company?.trim() || 'Нет данных';

        return (
          <Card
            key={ticket.id}
            className={cn(
              'h-full w-full cursor-pointer justify-between gap-2.5 border-fill-quaternary bg-fill-secondary px-4 py-3.5 light:bg-white',
              isSelected && 'border-primary bg-primary/10',
            )}
            onClick={() => onTicketClick(ticket.id)}
            aria-current={isSelected ? 'true' : undefined}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-semibold text-base text-text-quaternary">{title}</h3>
              {onTicketDelete ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Удалить ${title}`}
                  className="-mr-2 -mt-2 text-text-secondary hover:bg-rose-500/10 hover:text-rose-200"
                  onClick={(event) => {
                    event.stopPropagation();
                    onTicketDelete(ticket.id);
                  }}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                  }}
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : null}
            </div>
            <div className="flex items-center gap-3 text-text-secondary">
              <div className="flex items-center gap-1">
                <Calendar className="size-4" />
                <span className="font-medium text-xs leading-4">{dateLabel}</span>
              </div>
              <div className="flex items-center gap-1">
                <Clock className="size-4" />
                <span className="font-medium text-xs leading-4">{timeLabel}</span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center rounded bg-fill-tertiary px-1.5 py-0.5">
                <span className="font-semibold text-sm text-text-tertiary">
                  {ADMIN_APP_SUPPORT_STATUS_LABELS[ticket.status]}
                </span>
              </div>
              <div className="flex h-6 items-center rounded-md bg-button-secondary px-3 py-0.5">
                <span className="font-medium text-text-quaternary text-xs leading-4">{company}</span>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
};
