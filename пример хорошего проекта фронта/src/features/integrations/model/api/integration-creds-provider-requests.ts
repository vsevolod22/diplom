import {
  amoCrmCreateCredsApiV1CredAmoCrm,
  amoCrmDeleteCredsApiV1CredAmoCrm,
  amoCrmUpdateCredsApiV1CredAmoCrm,
  atlassianCreateCredsApiV1CredAtlassian,
  atlassianDeleteCredsApiV1CredAtlassian,
  atlassianUpdateCredsApiV1CredAtlassian,
  bitrix24CreateCredsApiV1CredBitrix24,
  bitrix24DeleteCredsApiV1CredBitrix24,
  bitrix24UpdateCredsApiV1CredBitrix24,
  trelloCreateCredsApiV1CredTrello,
  trelloDeleteCredsApiV1CredTrello,
  trelloUpdateCredsApiV1CredTrello,
  yandexCreateCredsApiV1CredYandex,
  yandexDeleteCredsApiV1CredYandex,
  yandexUpdateCredsApiV1CredYandex,
} from '@/shared/api/kubb';
import { kubbAuthClientConfig } from '@/shared/api/kubb-client-config';

import type { CredentialIntegrationProvider } from '../types/integration';

// Payload хранит только уже нормализованные значения полей интеграции.
export type IntegrationCredsPayloadValue = string | number;
export type IntegrationCredsPayload = Record<string, IntegrationCredsPayloadValue>;

type IntegrationRequestData<TRequest> = TRequest extends { data: infer TData } ? TData : never;

// Связывает провайдера с generated create-request, сохраняя единый интерфейс вызова.
export const createCredsRequestByProvider = {
  amo_crm: (data: IntegrationCredsPayload) =>
    amoCrmCreateCredsApiV1CredAmoCrm(
      {
        data:
          data as unknown as IntegrationRequestData<Parameters<typeof amoCrmCreateCredsApiV1CredAmoCrm>[0]>,
      },
      kubbAuthClientConfig,
    ),
  atlassian: (data: IntegrationCredsPayload) =>
    atlassianCreateCredsApiV1CredAtlassian(
      {
        data:
          data as unknown as IntegrationRequestData<Parameters<typeof atlassianCreateCredsApiV1CredAtlassian>[0]>,
      },
      kubbAuthClientConfig,
    ),
  bitrix24: (data: IntegrationCredsPayload) =>
    bitrix24CreateCredsApiV1CredBitrix24(
      {
        data:
          data as unknown as IntegrationRequestData<Parameters<typeof bitrix24CreateCredsApiV1CredBitrix24>[0]>,
      },
      kubbAuthClientConfig,
    ),
  trello: (data: IntegrationCredsPayload) =>
    trelloCreateCredsApiV1CredTrello(
      {
        data:
          data as unknown as IntegrationRequestData<Parameters<typeof trelloCreateCredsApiV1CredTrello>[0]>,
      },
      kubbAuthClientConfig,
    ),
  yandex: (data: IntegrationCredsPayload) =>
    yandexCreateCredsApiV1CredYandex(
      {
        data:
          data as unknown as IntegrationRequestData<Parameters<typeof yandexCreateCredsApiV1CredYandex>[0]>,
      },
      kubbAuthClientConfig,
    ),
} satisfies Record<CredentialIntegrationProvider, (data: IntegrationCredsPayload) => Promise<unknown>>;

// Обновляет credentials через canonical PATCH endpoint для уже подключённой интеграции.
export const updateCredsRequestByProvider = {
  amo_crm: (data: IntegrationCredsPayload) =>
    amoCrmUpdateCredsApiV1CredAmoCrm(
      {
        data:
          data as unknown as IntegrationRequestData<Parameters<typeof amoCrmUpdateCredsApiV1CredAmoCrm>[0]>,
      },
      kubbAuthClientConfig,
    ),
  atlassian: (data: IntegrationCredsPayload) =>
    atlassianUpdateCredsApiV1CredAtlassian(
      {
        data:
          data as unknown as IntegrationRequestData<Parameters<typeof atlassianUpdateCredsApiV1CredAtlassian>[0]>,
      },
      kubbAuthClientConfig,
    ),
  bitrix24: (data: IntegrationCredsPayload) =>
    bitrix24UpdateCredsApiV1CredBitrix24(
      {
        data:
          data as unknown as IntegrationRequestData<Parameters<typeof bitrix24UpdateCredsApiV1CredBitrix24>[0]>,
      },
      kubbAuthClientConfig,
    ),
  trello: (data: IntegrationCredsPayload) =>
    trelloUpdateCredsApiV1CredTrello(
      {
        data:
          data as unknown as IntegrationRequestData<Parameters<typeof trelloUpdateCredsApiV1CredTrello>[0]>,
      },
      kubbAuthClientConfig,
    ),
  yandex: (data: IntegrationCredsPayload) =>
    yandexUpdateCredsApiV1CredYandex(
      {
        data:
          data as unknown as IntegrationRequestData<Parameters<typeof yandexUpdateCredsApiV1CredYandex>[0]>,
      },
      kubbAuthClientConfig,
    ),
} satisfies Record<CredentialIntegrationProvider, (data: IntegrationCredsPayload) => Promise<unknown>>;

// Удаляет сохранённые credentials выбранного провайдера.
export const deleteCredsRequestByProvider = {
  amo_crm: () => amoCrmDeleteCredsApiV1CredAmoCrm(kubbAuthClientConfig),
  atlassian: () => atlassianDeleteCredsApiV1CredAtlassian(kubbAuthClientConfig),
  bitrix24: () => bitrix24DeleteCredsApiV1CredBitrix24(kubbAuthClientConfig),
  trello: () => trelloDeleteCredsApiV1CredTrello(kubbAuthClientConfig),
  yandex: () => yandexDeleteCredsApiV1CredYandex(kubbAuthClientConfig),
} satisfies Record<CredentialIntegrationProvider, () => Promise<unknown>>;
