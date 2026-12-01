import i18n from '@/shared/config/i18n/i18n';
import type { BodyTicketCreateTicketApiV1Ticket } from '@/shared/api/kubb/types';

import type { SupportRequestFormValues } from '../form/support-request-form';
import type { HelpCenterCurrentUser } from './resolve-help-center-current-user';

interface CreateSupportRequestTransportValuesOptions {
  values: SupportRequestFormValues;
  currentUser: HelpCenterCurrentUser | null;
}

/**
 * Собирает transport payload обращения без финальной валидации schema.
 * @param options Значения формы и минимальный снимок пользователя.
 * @returns Сырой payload для generated schema.
 */
export const createSupportRequestTransportValues = ({
  values,
  currentUser,
}: CreateSupportRequestTransportValuesOptions): BodyTicketCreateTicketApiV1Ticket => ({
  ticket_id: null,
  tema: values.tema,
  position: currentUser?.spec?.trim() ?? i18n.t('form.position_default', { ns: 'help-center' }),
  content: values.content,
  files: values.files.length > 0 ? values.files : null,
});
