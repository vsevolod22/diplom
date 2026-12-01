import { useIsMobile } from '@/shared/hooks';
import { Card } from '@/shared/ui';
import type { ReactNode } from 'react';
import type { AdminAppSupportTicket } from '../model/form/schema';
import { AdminSupportTicketsDesktopTable } from './AdminSupportTicketsDesktopTable';
import { AdminSupportTicketsMobileList } from './AdminSupportTicketsMobileList';

interface AdminSupportTicketsCardProps {
  emptyStateText?: string;
  headerSlot?: ReactNode;
  isLoading?: boolean;
  onTicketClick: (ticketId: number) => void;
  onTicketDelete?: (ticketId: number) => void;
  selectedTicketId?: number | null;
  tickets: AdminAppSupportTicket[];
  title?: string;
}

export const AdminSupportTicketsCard = ({
  emptyStateText = 'По текущим фильтрам обращений нет.',
  headerSlot,
  isLoading = false,
  onTicketClick,
  onTicketDelete,
  selectedTicketId = null,
  tickets,
  title,
}: AdminSupportTicketsCardProps) => {
  const isMobile = useIsMobile();
  const shouldRenderHeader = Boolean(title || headerSlot);

  if (isMobile) {
    return (
      <div className="flex flex-col gap-5">
        {shouldRenderHeader ? (
          <div className="flex w-full flex-col gap-3">
            <div className="flex w-full items-center justify-between gap-3">
              {title ? <h2 className="font-semibold text-2xl text-text-quaternary">{title}</h2> : <div />}
              {headerSlot}
            </div>
          </div>
        ) : null}
        <AdminSupportTicketsMobileList
          tickets={tickets}
          isLoading={isLoading}
          onTicketClick={onTicketClick}
          onTicketDelete={onTicketDelete}
          selectedTicketId={selectedTicketId}
          emptyStateText={emptyStateText}
        />
      </div>
    );
  }

  return (
    <Card className="flex h-full flex-col gap-0 p-0">
      {shouldRenderHeader ? (
        <div className="hidden items-center justify-between border-b border-fill-quaternary/70 px-6 py-5 lg:flex">
          {title ? <h2 className="font-semibold text-[1.75rem] text-text-quaternary">{title}</h2> : <div />}
          {headerSlot}
        </div>
      ) : null}
      <div className="min-h-0 flex-1 p-4">
        <AdminSupportTicketsDesktopTable
          tickets={tickets}
          isLoading={isLoading}
          onTicketClick={onTicketClick}
          onTicketDelete={onTicketDelete}
          selectedTicketId={selectedTicketId}
          emptyStateText={emptyStateText}
        />
      </div>
    </Card>
  );
};
