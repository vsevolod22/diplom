import { Button } from '@/shared/ui';
import type { AdminAppSupportTicket } from '../../model/form/schema';
import { AdminNotice } from '../../../../shared/ui/AdminNotice';
import { AdminSupportTicketsCard } from '../../ui/AdminSupportTicketsCard';

interface AdminSupportQueueTableProps {
  errorMessage?: string;
  isError: boolean;
  isLoading: boolean;
  onDeleteTicket: (ticketId: number) => void;
  onRetry: () => void;
  onSelectTicket: (ticketId: number) => void;
  selectedTicketId: number | null;
  tickets: AdminAppSupportTicket[];
}

export const AdminSupportQueueTable = ({
  errorMessage,
  isError,
  isLoading,
  onDeleteTicket,
  onRetry,
  onSelectTicket,
  selectedTicketId,
  tickets,
}: AdminSupportQueueTableProps) => {
  const shouldRenderErrorState = isError && tickets.length === 0;

  return (
    <section className="space-y-4">
      {shouldRenderErrorState ? (
        <AdminNotice
          title="Не удалось загрузить очередь"
          tone="error"
          size="lg"
          action={
            <Button
              type="button"
              onClick={onRetry}
              size="default"
              className="bg-rose-200 text-rose-950 hover:bg-white"
            >
              Повторить
            </Button>
          }
        >
          {errorMessage ?? 'Повторите запрос ещё раз.'}
        </AdminNotice>
      ) : (
        <>
          {isError && tickets.length > 0 ? (
            <AdminNotice tone="warning">
              {errorMessage ?? 'Список может быть неактуален. Попробуйте обновить очередь.'}
            </AdminNotice>
          ) : null}

          <AdminSupportTicketsCard
            tickets={tickets}
            isLoading={isLoading}
            onTicketClick={onSelectTicket}
            onTicketDelete={onDeleteTicket}
            selectedTicketId={selectedTicketId}
            emptyStateText="По текущим фильтрам обращений нет."
          />
        </>
      )}
    </section>
  );
};
