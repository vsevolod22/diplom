import { ArrowRight } from 'lucide-react';
import { Button } from '@/shared/ui';
import { Link } from 'react-router-dom';
import type { AdminAppSupportTicket } from '../../../support/model/form/schema';
import { AdminSupportTicketsCard } from '../../../support/ui/AdminSupportTicketsCard';
import { ADMIN_APP_ROUTE_PATHS } from '../../../../shared/config/route-paths';
import { AdminNotice } from '../../../../shared/ui/AdminNotice';

interface AdminOverviewRecentSupportSectionProps {
  errorMessage?: string;
  isError: boolean;
  isLoading: boolean;
  onTicketClick: (ticketId: number) => void;
  tickets: AdminAppSupportTicket[];
}

export const AdminOverviewRecentSupportSection = ({
  errorMessage,
  isError,
  isLoading,
  onTicketClick,
  tickets,
}: AdminOverviewRecentSupportSectionProps) => {
  return (
    <section className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold text-text-quaternary">Последние обращения</h2>
        <Button asChild className="gap-2">
          <Link to={ADMIN_APP_ROUTE_PATHS.support}>
            Все обращения
            <ArrowRight className="size-4" />
          </Link>
        </Button>
      </div>

      {isError ? (
        <AdminNotice tone="warning">
          {errorMessage ?? 'Не удалось загрузить обращения. Попробуйте повторить позже.'}
        </AdminNotice>
      ) : null}

      <div className="min-h-0 flex-1">
        <AdminSupportTicketsCard
          tickets={tickets}
          isLoading={isLoading}
          onTicketClick={onTicketClick}
          emptyStateText="Обращений пока нет."
        />
      </div>
    </section>
  );
};
