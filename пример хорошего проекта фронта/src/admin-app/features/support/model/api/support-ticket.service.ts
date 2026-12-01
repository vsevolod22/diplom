import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ticketPatchDTOSchema,
  ticketListTicketsApiV1TicketQueryKey,
  useTicketDeleteTicketApiV1TicketTopicId,
  useTicketPatchTicketApiV1TicketTopicId,
} from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import type { ResponseConfig } from '@/shared/api/request-client';
import type { TicketListItemDTO } from '@/shared/api/kubb/types';
import { adminAppSupportTicketSchema, type AdminAppSupportStatusUpdateFormValues } from '../form/schema';
import { resolveAdminAppSupportErrorMessage } from '../utils/support-error';

interface UpdateSupportTicketOptions {
  ticketId: number;
  values: AdminAppSupportStatusUpdateFormValues;
}

export const useAdminSupportTicketService = () => {
  const queryClient = useQueryClient();

  const invalidateSupportTickets = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ticketListTicketsApiV1TicketQueryKey() });
  }, [queryClient]);

  const patchSupportTicketListCache = useCallback(
    (updatedTicket: TicketListItemDTO) => {
      queryClient.setQueryData<ResponseConfig<TicketListItemDTO[]>>(
        ticketListTicketsApiV1TicketQueryKey(),
        (current) => {
          if (!current?.data) {
            return current;
          }

          return {
            ...current,
            data: current.data.map((ticket) => (ticket.id === updatedTicket.id ? updatedTicket : ticket)),
          };
        },
      );
    },
    [queryClient],
  );

  const updateTicketMutation = useTicketPatchTicketApiV1TicketTopicId({
    ...kubbAuthHookClientOptions,
  });

  const deleteTicketMutation = useTicketDeleteTicketApiV1TicketTopicId({
    ...kubbAuthHookClientOptions,
    mutation: {
      onSettled: () => {
        void invalidateSupportTickets();
      },
    },
  });

  const updateTicket = useCallback(
    async ({ ticketId, values }: UpdateSupportTicketOptions) => {
      const data = ticketPatchDTOSchema.parse({
        note: values.note || null,
        owner_key: values.owner === 'unassigned' ? null : values.owner,
        status: values.status,
      });

      const response = await updateTicketMutation.mutateAsync({
        topic_id: ticketId,
        data,
      });
      const updatedTicket = adminAppSupportTicketSchema.parse({
        ...response.data,
        owner_key: data.owner_key,
        status: data.status,
      });

      patchSupportTicketListCache(updatedTicket);

      return updatedTicket;
    },
    [patchSupportTicketListCache, updateTicketMutation],
  );

  const deleteTicket = useCallback(
    async (ticketId: number) => {
      const response = await deleteTicketMutation.mutateAsync({ topic_id: ticketId });
      return response.data;
    },
    [deleteTicketMutation],
  );

  return {
    updateTicket,
    deleteTicket,
    isUpdatingTicket: updateTicketMutation.isPending,
    isUpdateTicketSuccess: updateTicketMutation.isSuccess,
    isDeletingTicket: deleteTicketMutation.isPending,
    resetUpdateTicket: updateTicketMutation.reset,
    resetDeleteTicket: deleteTicketMutation.reset,
    deleteTicketErrorMessage: deleteTicketMutation.isError
      ? resolveAdminAppSupportErrorMessage(deleteTicketMutation.error)
      : undefined,
  };
};
