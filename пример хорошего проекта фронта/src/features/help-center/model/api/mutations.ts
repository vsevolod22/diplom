import { useCallback } from 'react';

import { useTicketCreateTicketApiV1Ticket } from '@/shared/api/kubb';
import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';
import type { BodyTicketCreateTicketApiV1Ticket, UserPublicDTO } from '@/shared/api/kubb/types';

import type { SupportRequestFormValues } from '../form/support-request-form';
import { supportRequestTransportSchema } from '../form/support-request-form';
import { createSupportRequestTransportValues } from '../utils/create-support-request-transport-values';
import { resolveHelpCenterCurrentUser } from '../utils/resolve-help-center-current-user';

interface PrepareSupportRequestMutationRequestOptions {
  values: SupportRequestFormValues;
  user: UserPublicDTO | null;
}
/**
 * Подготавливает payload обращения и валидирует его generated transport schema.
 * @returns Готовый payload для Kubb mutation.
 */
export const prepareSupportRequestMutationRequest = ({
  values,
  user,
}: PrepareSupportRequestMutationRequestOptions): BodyTicketCreateTicketApiV1Ticket => {
  const currentUser = resolveHelpCenterCurrentUser(user);
  return supportRequestTransportSchema.parse(createSupportRequestTransportValues({ values, currentUser }));
};

interface SubmitSupportRequestOptions {
  data: BodyTicketCreateTicketApiV1Ticket;
}

/**
 * Kubb-first сервис мутации отправки обращения в поддержку.
 * @returns Метод отправки и флаг состояния отправки.
 */
export const useSupportRequestMutation = () => {
  const supportRequestMutation = useTicketCreateTicketApiV1Ticket(kubbAuthHookClientOptions);

  const submitSupportRequest = useCallback(
    ({ data }: SubmitSupportRequestOptions) => supportRequestMutation.mutateAsync({ data }),
    [supportRequestMutation],
  );

  return {
    submitSupportRequest,
    isSubmitting: supportRequestMutation.isPending,
  };
};
