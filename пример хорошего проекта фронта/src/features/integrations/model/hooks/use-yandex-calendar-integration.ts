import { useCallback, useMemo, useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  integrationsAuthorizeApiV1IntegrationsYandexCalendarAuthorizeQueryOptions,
  integrationsStatusApiV1IntegrationsYandexCalendarStatusQueryKey,
  useIntegrationsDisconnectApiV1IntegrationsYandexCalendarDisconnect,
  useIntegrationsStatusApiV1IntegrationsYandexCalendarStatus,
  useIntegrationsSubmitCodeApiV1IntegrationsYandexCalendarSubmitCode,
} from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';
import type { AuthorizeResponseDTO, ConnectedStatusDTO } from '@/shared/api/kubb/types';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';

const resolveActionErrorMessage = (error: unknown, fallback: string): string => {
  const parsedError = parseApiError(error);

  return formatApiErrorMessage(parsedError.detail) ?? parsedError.message ?? fallback;
};

export interface YandexCalendarIntegrationState {
  status: ConnectedStatusDTO | undefined;
  authorizeContext: AuthorizeResponseDTO | null;
  isConnected: boolean;
  externalAccountId: string | null;
  isChecking: boolean;
  isAuthorizing: boolean;
  isSubmittingCode: boolean;
  isDisconnecting: boolean;
  isBusy: boolean;
  statusErrorMessage?: string;
  actionErrorMessage?: string;
  openAuthorizePage: () => Promise<boolean>;
  submitCode: (code: string) => Promise<boolean>;
  disconnect: () => Promise<boolean>;
  refetchStatus: () => Promise<unknown>;
}

export const useYandexCalendarIntegration = (): YandexCalendarIntegrationState => {
  const { t } = useTranslation('project');
  const queryClient = useQueryClient();
  const [authorizeContext, setAuthorizeContext] = useState<AuthorizeResponseDTO | null>(null);
  const [isAuthorizing, setIsAuthorizing] = useState(false);
  const [actionErrorMessage, setActionErrorMessage] = useState<string>();

  const statusQuery = useIntegrationsStatusApiV1IntegrationsYandexCalendarStatus<ConnectedStatusDTO>({
    client: kubbAuthClientConfig,
    query: {
      select: (response) => response.data,
    },
  });

  const submitCodeMutation = useIntegrationsSubmitCodeApiV1IntegrationsYandexCalendarSubmitCode({
    client: kubbAuthClientConfig,
  });
  const disconnectMutation = useIntegrationsDisconnectApiV1IntegrationsYandexCalendarDisconnect({
    client: kubbAuthClientConfig,
  });

  const invalidateStatus = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: integrationsStatusApiV1IntegrationsYandexCalendarStatusQueryKey(),
    });
  }, [queryClient]);

  const openAuthorizePage = useCallback(async () => {
    setIsAuthorizing(true);
    setActionErrorMessage(undefined);

    try {
      const response = await queryClient.fetchQuery(
        integrationsAuthorizeApiV1IntegrationsYandexCalendarAuthorizeQueryOptions(kubbAuthClientConfig),
      );
      const context = response.data;
      setAuthorizeContext(context);

      if (typeof window !== 'undefined') {
        const popup = window.open(context.authorize_url, '_blank', 'width=720,height=800');
        if (!popup) {
          window.location.assign(context.authorize_url);
        }
      }

      toast.success(
        t('integrations.yandex_calendar.toasts.authorization_opened', {
          defaultValue: 'Страница Яндекса открыта. Вставьте код подтверждения здесь.',
        }),
      );
      return true;
    } catch (error) {
      const message = resolveActionErrorMessage(
        error,
        t('integrations.yandex_calendar.toasts.authorization_error', {
          defaultValue: 'Не удалось открыть страницу доступа Яндекса.',
        }),
      );
      setActionErrorMessage(message);
      toast.error(message);
      return false;
    } finally {
      setIsAuthorizing(false);
    }
  }, [queryClient, t]);

  const submitCode = useCallback(
    async (code: string) => {
      setActionErrorMessage(undefined);

      try {
        await submitCodeMutation.mutateAsync({
          data: {
            code,
          },
        });
        await invalidateStatus();
        setAuthorizeContext(null);
        toast.success(
          t('integrations.yandex_calendar.toasts.connected', {
            defaultValue: 'Яндекс Календарь подключён.',
          }),
        );
        return true;
      } catch (error) {
        const message = resolveActionErrorMessage(
          error,
          t('integrations.yandex_calendar.toasts.submit_error', {
            defaultValue: 'Не удалось подтвердить код Яндекса.',
          }),
        );
        setActionErrorMessage(message);
        toast.error(message);
        return false;
      }
    },
    [invalidateStatus, submitCodeMutation, t],
  );

  const disconnect = useCallback(async () => {
    setActionErrorMessage(undefined);

    try {
      await disconnectMutation.mutateAsync();
      await invalidateStatus();
      setAuthorizeContext(null);
      toast.success(
        t('integrations.yandex_calendar.toasts.disconnected', {
          defaultValue: 'Яндекс Календарь отключён.',
        }),
      );
      return true;
    } catch (error) {
      const message = resolveActionErrorMessage(
        error,
        t('integrations.yandex_calendar.toasts.disconnect_error', {
          defaultValue: 'Не удалось отключить Яндекс Календарь.',
        }),
      );
      setActionErrorMessage(message);
      toast.error(message);
      return false;
    }
  }, [disconnectMutation, invalidateStatus, t]);

  const statusErrorMessage = useMemo(() => {
    if (!statusQuery.isError) {
      return undefined;
    }

    return resolveActionErrorMessage(
      statusQuery.error,
      t('integrations.yandex_calendar.toasts.status_error', {
        defaultValue: 'Не удалось загрузить состояние Яндекс Календаря.',
      }),
    );
  }, [statusQuery.error, statusQuery.isError, t]);

  return {
    status: statusQuery.data,
    authorizeContext,
    isConnected: Boolean(statusQuery.data?.connected),
    externalAccountId: statusQuery.data?.external_account_id ?? null,
    isChecking: statusQuery.isLoading || statusQuery.isFetching,
    isAuthorizing,
    isSubmittingCode: submitCodeMutation.isPending,
    isDisconnecting: disconnectMutation.isPending,
    isBusy: isAuthorizing || submitCodeMutation.isPending || disconnectMutation.isPending,
    statusErrorMessage,
    actionErrorMessage,
    openAuthorizePage,
    submitCode,
    disconnect,
    refetchStatus: statusQuery.refetch,
  };
};
