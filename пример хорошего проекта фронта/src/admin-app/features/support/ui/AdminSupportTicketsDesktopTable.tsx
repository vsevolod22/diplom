import { Button, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { Trash2 } from 'lucide-react';
import { ADMIN_APP_SUPPORT_STATUS_LABELS, type AdminAppSupportTicket } from '../model/form/schema';
import {
  resolveAdminSupportTicketRequesterEmails,
  resolveAdminSupportTicketRequesterName,
} from '../model/utils/support-ticket-contacts';
import { formatAdminSupportTicketDateParts } from './admin-support-ticket-date';
import { AdminSupportTicketRequesterCell } from './AdminSupportTicketRequesterCell';

const ADMIN_SUPPORT_STATUS_BADGE_CLASS_NAMES: Record<AdminAppSupportTicket['status'], string> = {
  new: 'bg-primary/15 text-primary',
  in_progress: 'bg-amber-500/15 text-amber-200',
  waiting_company: 'bg-violet-500/15 text-violet-200',
  resolved: 'bg-status-active/15 text-status-active',
};

interface AdminSupportTicketsDesktopTableProps {
  emptyStateText: string;
  isLoading: boolean;
  onTicketClick: (ticketId: number) => void;
  onTicketDelete?: (ticketId: number) => void;
  selectedTicketId: number | null;
  tickets: AdminAppSupportTicket[];
}

const AdminSupportTicketRowSkeleton = ({ hasActions }: { hasActions: boolean }) => (
  <TableRow className="h-14 border-0">
    <TableCell className="px-6 py-4">
      <Skeleton className="h-5 w-32" />
    </TableCell>
    <TableCell className="px-6 py-4">
      <Skeleton className="h-6 w-16 rounded" />
    </TableCell>
    <TableCell className="px-6 py-4">
      <Skeleton className="h-5 w-24" />
    </TableCell>
    <TableCell className="px-6 py-4">
      <Skeleton className="h-5 w-40" />
    </TableCell>
    <TableCell className="px-6 py-4">
      <Skeleton className="h-5 w-28" />
    </TableCell>
    {hasActions ? (
      <TableCell className="px-6 py-4">
        <Skeleton className="h-5 w-5" />
      </TableCell>
    ) : null}
  </TableRow>
);

export const AdminSupportTicketsDesktopTable = ({
  emptyStateText,
  isLoading,
  onTicketClick,
  onTicketDelete,
  selectedTicketId,
  tickets,
}: AdminSupportTicketsDesktopTableProps) => {
  const hasActions = Boolean(onTicketDelete);

  return (
    <Table
      className={cn(
        'border-separate border-spacing-x-0 border-spacing-y-3',
        tickets.length === 0 && !isLoading && 'h-full',
      )}
    >
      <TableHeader>
        <TableRow className="border-0 hover:bg-transparent">
          <TableHead className="border-0 px-6 py-2 font-semibold text-base text-text-secondary">
            Обращение
          </TableHead>
          <TableHead className="border-0 px-6 py-2 font-semibold text-base text-text-secondary">
            Статус
          </TableHead>
          <TableHead className="border-0 px-6 py-2 font-semibold text-base text-text-secondary">
            Компания
          </TableHead>
          <TableHead className="border-0 px-6 py-2 font-semibold text-base text-text-secondary">
            Дата
          </TableHead>
          <TableHead className="border-0 px-6 py-2 font-semibold text-base text-text-secondary">
            Заявитель
          </TableHead>
          {hasActions ? (
            <TableHead className="border-0 px-6 py-2 text-right font-semibold text-base text-text-secondary">
              Действия
            </TableHead>
          ) : null}
        </TableRow>
      </TableHeader>
      <TableBody className={cn(tickets.length === 0 && !isLoading && 'h-full')}>
        {isLoading ? (
          Array.from({ length: 6 }).map((_, index) => (
            <AdminSupportTicketRowSkeleton key={index} hasActions={hasActions} />
          ))
        ) : tickets.length > 0 ? (
          tickets.map((ticket) => {
            const { dateLabel, timeLabel } = formatAdminSupportTicketDateParts(ticket.updated_at);
            const isSelected = selectedTicketId === ticket.id;
            const title = ticket.name?.trim() || `Обращение #${ticket.id}`;
            const company = ticket.company?.trim() || 'Нет данных';
            const requesterEmails = resolveAdminSupportTicketRequesterEmails(ticket);
            const requesterName = resolveAdminSupportTicketRequesterName(ticket);
            const requesterPosition = ticket.position?.trim() || 'Не указана';

            return (
              <TableRow
                key={ticket.id}
                className={cn(
                  'group mb-3 h-14 cursor-pointer border-0',
                  isSelected && '[&_td]:bg-primary/10',
                )}
                onClick={() => onTicketClick(ticket.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onTicketClick(ticket.id);
                  }
                }}
                tabIndex={0}
                aria-current={isSelected ? 'true' : undefined}
              >
                <TableCell className="rounded-l-lg bg-fill-secondary/80 px-6 py-4 transition-colors group-hover:bg-fill-secondary">
                  <div className="flex max-w-85 flex-col gap-1">
                    <span title={title} className="truncate font-semibold text-base text-text-quaternary">
                      {title}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="bg-fill-secondary/80 px-6 py-4 transition-colors group-hover:bg-fill-secondary">
                  <div
                    className={cn(
                      'inline-flex items-center rounded-md px-2 py-1',
                      ADMIN_SUPPORT_STATUS_BADGE_CLASS_NAMES[ticket.status],
                    )}
                  >
                    <span className="font-semibold text-sm">
                      {ADMIN_APP_SUPPORT_STATUS_LABELS[ticket.status]}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="bg-fill-secondary/80 px-6 py-4 transition-colors group-hover:bg-fill-secondary">
                  <span className="font-semibold text-base text-text-quaternary">{company}</span>
                </TableCell>
                <TableCell className="bg-fill-secondary/80 px-6 py-4 transition-colors group-hover:bg-fill-secondary">
                  <span className="font-semibold text-base text-text-tertiary">
                    {timeLabel ? `${dateLabel} ${timeLabel}` : dateLabel}
                  </span>
                </TableCell>
                <TableCell
                  className={cn(
                    'bg-fill-secondary/80 px-6 py-4 transition-colors group-hover:bg-fill-secondary',
                    !hasActions && 'rounded-r-lg',
                  )}
                >
                  <AdminSupportTicketRequesterCell
                    name={requesterName}
                    position={requesterPosition}
                    primaryEmail={requesterEmails.primaryEmail}
                    secondaryEmail={requesterEmails.secondaryEmail}
                  />
                </TableCell>
                {hasActions ? (
                  <TableCell className="rounded-r-lg bg-fill-secondary/80 px-6 py-4 text-right transition-colors group-hover:bg-fill-secondary">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Удалить ${title}`}
                      className="text-text-secondary hover:bg-rose-500/10 hover:text-rose-200"
                      onClick={(event) => {
                        event.stopPropagation();
                        onTicketDelete?.(ticket.id);
                      }}
                      onKeyDown={(event) => {
                        event.stopPropagation();
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </TableCell>
                ) : null}
              </TableRow>
            );
          })
        ) : (
          <TableRow className="h-full">
            <TableCell colSpan={hasActions ? 6 : 5} className="h-full text-center align-middle">
              <div className="flex h-full items-center justify-center">
                <p className="text-text-secondary">{emptyStateText}</p>
              </div>
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
};
