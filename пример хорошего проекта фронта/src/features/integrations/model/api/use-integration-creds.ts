import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  useAmoCrmCheckExistsCredsApiV1CredAmoCrmExists,
  useAtlassianCheckExistsCredsApiV1CredAtlassianExists,
  useBitrix24CheckExistsCredsApiV1CredBitrix24Exists,
  useTrelloCheckExistsCredsApiV1CredTrelloExists,
  useYandexCheckExistsCredsApiV1CredYandexExists,
} from '@/shared/api/kubb';
import { parseApiError } from '@/shared/api/parse-api-error';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import i18n from '@/shared/config/i18n/i18n';
import { toast } from 'sonner';

import type { ProjectIntegrationSubmitValues } from '../form/schema';
import type { CredentialIntegrationProvider, IntegrationProvider } from '../types/integration';
import {
  createCredsRequestByProvider,
  deleteCredsRequestByProvider,
  updateCredsRequestByProvider,
  type IntegrationCredsPayload,
} from './integration-creds-provider-requests';

export type { IntegrationProvider };
export type { CredentialIntegrationProvider };

type IntegrationExistsQuery = Pick<
  ReturnType<typeof useAmoCrmCheckExistsCredsApiV1CredAmoCrmExists<boolean>>,
  'data' | 'isError' | 'isLoading' | 'isFetching' | 'error' | 'refetch'
>;

// Нормализует слабый backend-ответ до простого boolean-флага наличия интеграции.
const normalizeIntegrationExistsValue = (data: unknown): boolean => {
  if (typeof data === 'boolean') {
    return data;
  }

  if (data && typeof data === 'object') {
    if ('exists' in data) {
      return Boolean((data as { exists?: unknown }).exists);
    }

    if ('status' in data) {
      return String((data as { status?: unknown }).status).toLowerCase() === 'ok';
    }

    return true;
  }

  return Boolean(data);
};

// Убирает пустые поля и сохраняет числовые значения без преобразования в строки.
const buildIntegrationCredsPayload = (values: ProjectIntegrationSubmitValues): IntegrationCredsPayload =>
  Object.entries(values).reduce<IntegrationCredsPayload>((acc, [key, value]) => {
    if (typeof value === 'number') {
      acc[key] = value;
      return acc;
    }

    if (typeof value === 'string' && value !== '') {
      acc[key] = value;
    }

    return acc;
  }, {});

// Возвращает человекочитаемое сообщение для toast при ошибке сохранения/удаления.
const resolveIntegrationMutationErrorMessage = (error: unknown): string => {
  const parsedError = parseApiError(error);

  if (parsedError.status === 400) {
    return i18n.t('integrations.toasts.validation', {
      ns: 'project',
      defaultValue: 'Проверьте введённые данные',
    });
  }

  if (parsedError.status === 401 || parsedError.status === 403) {
    return i18n.t('integrations.toasts.auth', {
      ns: 'project',
      defaultValue: 'Недостаточно прав для выполнения действия',
    });
  }

  if (parsedError.status === 429) {
    return i18n.t('integrations.toasts.rate', {
      ns: 'project',
      defaultValue: 'Слишком много запросов, попробуйте позже',
    });
  }

  return (
    formatApiErrorMessage(parsedError.detail) ??
    parsedError.message ??
    i18n.t('integrations.toasts.save_error', { ns: 'project', defaultValue: 'Не удалось сохранить интеграцию' })
  );
};

// Возвращает canonical server state для конкретного провайдера.
export const useIntegrationExists = (provider: CredentialIntegrationProvider) => {
  const querySelect = (response: { data: unknown }): boolean =>
    normalizeIntegrationExistsValue(response.data);

  const amoCrmQuery = useAmoCrmCheckExistsCredsApiV1CredAmoCrmExists<boolean>({
    client: kubbAuthClientConfig,
    query: {
      enabled: provider === 'amo_crm',
      select: querySelect,
    },
  });
  const atlassianQuery = useAtlassianCheckExistsCredsApiV1CredAtlassianExists<boolean>({
    client: kubbAuthClientConfig,
    query: {
      enabled: provider === 'atlassian',
      select: querySelect,
    },
  });
  const bitrix24Query = useBitrix24CheckExistsCredsApiV1CredBitrix24Exists<boolean>({
    client: kubbAuthClientConfig,
    query: {
      enabled: provider === 'bitrix24',
      select: querySelect,
    },
  });
  const trelloQuery = useTrelloCheckExistsCredsApiV1CredTrelloExists<boolean>({
    client: kubbAuthClientConfig,
    query: {
      enabled: provider === 'trello',
      select: querySelect,
    },
  });
  const yandexQuery = useYandexCheckExistsCredsApiV1CredYandexExists<boolean>({
    client: kubbAuthClientConfig,
    query: {
      enabled: provider === 'yandex',
      select: querySelect,
    },
  });

  const queryByProvider = {
    amo_crm: amoCrmQuery,
    atlassian: atlassianQuery,
    bitrix24: bitrix24Query,
    trello: trelloQuery,
    yandex: yandexQuery,
  } satisfies Record<CredentialIntegrationProvider, IntegrationExistsQuery>;

  const query = queryByProvider[provider];

  const exists = query.isError ? false : (query.data ?? false);

  return {
    exists,
    isChecking: query.isLoading || query.isFetching,
    isError: query.isError,
    errorMessage: query.isError ? formatApiErrorMessage(parseApiError(query.error).detail) : undefined,
    refetch: query.refetch,
  };
};

// Инкапсулирует create/update/delete мутации для credentials выбранного провайдера.
export const useIntegrationSave = (provider: CredentialIntegrationProvider) => {
  const { t } = useTranslation('project');
  const createMutation = useMutation({
    mutationFn: (body: IntegrationCredsPayload) => createCredsRequestByProvider[provider](body),
  });
  const updateMutation = useMutation({
    mutationFn: (body: IntegrationCredsPayload) => updateCredsRequestByProvider[provider](body),
  });
  const deleteMutation = useMutation({
    mutationFn: deleteCredsRequestByProvider[provider],
  });

  const saveCreds = async (exists: boolean, values: ProjectIntegrationSubmitValues): Promise<boolean> => {
    const payloadBody = buildIntegrationCredsPayload(values);
    const mutation = exists ? updateMutation : createMutation;

    try {
      await mutation.mutateAsync(payloadBody);
      toast.success(t('integrations.toasts.saved', { defaultValue: 'Сохранено' }));
      return true;
    } catch (error) {
      toast.error(resolveIntegrationMutationErrorMessage(error));
      return false;
    }
  };

  const deleteCreds = async (): Promise<boolean> => {
    try {
      await deleteMutation.mutateAsync();
      toast.success(t('integrations.toasts.saved', { defaultValue: 'Сохранено' }));
      return true;
    } catch (error) {
      toast.error(resolveIntegrationMutationErrorMessage(error));
      return false;
    }
  };

  return {
    saveCreds,
    deleteCreds,
    isSaving: createMutation.isPending || updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
  };
};
