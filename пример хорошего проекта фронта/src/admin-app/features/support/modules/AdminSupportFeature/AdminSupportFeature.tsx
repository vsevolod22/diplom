import { useAdminSupportWorkspace } from '../../model/read-model/use-admin-support-workspace';
import { AdminSupportFiltersForm } from '../AdminSupportQueue/AdminSupportFiltersForm';
import { AdminSupportQueueTable } from '../AdminSupportQueue/AdminSupportQueueTable';
import { AdminSupportTicketDeleteDialog } from '../AdminSupportTicketDetail/AdminSupportTicketDeleteDialog';
import { AdminSupportTicketModal } from '../AdminSupportTicketDetail/AdminSupportTicketModal';

export const AdminSupportFeature = () => {
  const {
    actions,
    activeFiltersCount,
    committedFilters,
    filterOptionsQuery,
    selectedTicket,
    selectedTicketId,
    ticketPendingDeletion,
    ticketsQuery,
    visibleTickets,
  } = useAdminSupportWorkspace();

  return (
    <div className="flex h-full flex-col gap-6 px-5 py-7 lg:gap-10 lg:px-11 lg:py-12">
      <AdminSupportFiltersForm
        activeFiltersCount={activeFiltersCount}
        errorMessage={filterOptionsQuery.errorMessage}
        filterOptions={filterOptionsQuery.filterOptions}
        isPending={ticketsQuery.isFetching}
        onReset={actions.resetCommittedFilters}
        onSubmit={actions.setCommittedFilters}
        value={committedFilters}
      />

      <AdminSupportQueueTable
        errorMessage={ticketsQuery.errorMessage}
        isError={ticketsQuery.isError}
        isLoading={ticketsQuery.isLoading}
        onRetry={() => {
          void ticketsQuery.refetch();
        }}
        onSelectTicket={actions.setSelectedTicketId}
        onDeleteTicket={actions.setTicketIdPendingDeletion}
        selectedTicketId={selectedTicketId}
        tickets={visibleTickets}
      />

      <AdminSupportTicketModal
        open={Boolean(selectedTicket)}
        onDeleteTicket={actions.setTicketIdPendingDeletion}
        onOpenChange={(open) => {
          if (!open) {
            actions.resetTicketFlow();
          }
        }}
        ticket={selectedTicket}
      />

      <AdminSupportTicketDeleteDialog
        open={Boolean(ticketPendingDeletion)}
        ticket={ticketPendingDeletion}
        onOpenChange={(open) => {
          if (!open) {
            actions.setTicketIdPendingDeletion(null);
          }
        }}
        onDeleted={() => {
          actions.resetTicketFlow();
        }}
      />
    </div>
  );
};
