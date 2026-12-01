import {
  getAdminSupportTicketDetail,
  getAdminSupportTickets,
  resetAdminSupportBoundaryOwner,
  updateAdminSupportTicketStatus,
} from '@/features/admin/support/api';
import { adminSupportDefaultFilters } from '@/features/admin/support/schema';

describe('admin support temporary boundary owner', () => {
  beforeEach(() => {
    resetAdminSupportBoundaryOwner();
  });

  it('filters tickets by committed support filters', async () => {
    const tickets = await getAdminSupportTickets({
      filters: {
        ...adminSupportDefaultFilters,
        owner: 'operations',
        status: 'in_progress',
      },
    });

    expect(tickets).toHaveLength(1);
    expect(tickets[0]?.owner_key).toBe('operations');
    expect(tickets[0]?.status).toBe('in_progress');
  });

  it('updates status and keeps the detail boundary in sync', async () => {
    const updatedTicket = await updateAdminSupportTicketStatus({
      ticketId: '11111111-1111-4111-8111-111111111111',
      values: {
        note: 'Assigned to operations and investigating the SSO redirect loop.',
        owner: 'operations',
        status: 'in_progress',
      },
    });

    const detail = await getAdminSupportTicketDetail({ ticketId: updatedTicket.id });

    expect(updatedTicket.status).toBe('in_progress');
    expect(updatedTicket.owner_key).toBe('operations');
    expect(updatedTicket.status_history[0]?.note).toContain('SSO redirect loop');
    expect(detail.status).toBe('in_progress');
    expect(detail.owner_key).toBe('operations');
  });
});
