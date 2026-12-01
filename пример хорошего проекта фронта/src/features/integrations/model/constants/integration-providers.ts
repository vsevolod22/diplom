import i18n from '@/shared/config/i18n/i18n';

import type {
  IntegrationProvider,
  ProjectIntegrationFieldDefinition,
  ProjectIntegrationInitialValues,
} from '../types/integration';

type LocalizedText = () => string;

const tr = (key: string): LocalizedText => () => i18n.t(key, { ns: 'project' });
const txt = (value: string): LocalizedText => () => value;

// Описывает сырой конфиг поля до приведения к UI-модели интеграции.
export interface IntegrationProviderFieldConfig
  extends Omit<ProjectIntegrationFieldDefinition, 'label' | 'placeholder'> {
  label: LocalizedText;
  placeholder?: LocalizedText;
}

// Хранит декларативное описание интеграции до подстановки project-specific данных.
export interface IntegrationProviderConfig {
  id: IntegrationProvider;
  title: LocalizedText;
  description?: LocalizedText;
  logo?: {
    label: LocalizedText;
    className?: string;
  };
  fields: IntegrationProviderFieldConfig[];
  initialValues?:
    | ProjectIntegrationInitialValues
    | ((context: { projectId: string }) => ProjectIntegrationInitialValues);
}

// Список провайдеров остаётся единственным источником правды для построения UI вкладки.
export const INTEGRATION_PROVIDERS = [
  {
    id: 'yandex_calendar',
    title: txt('Yandex Calendar'),
    description: tr('integrations.providers.yandex_calendar.description'),
    logo: { label: tr('integrations.providers.yandex_calendar.logo_label') },
    fields: [],
  },
  {
    id: 'yandex',
    title: txt('Yandex'),
    description: tr('integrations.providers.yandex.description'),
    logo: { label: tr('integrations.providers.yandex.logo_label') },
    fields: [
      {
        name: 'org_id',
        label: tr('integrations.providers.yandex.fields.org_id'),
        placeholder: txt('Org Id Alt*'),
      },
      {
        name: 'oauth_token',
        label: txt('OAuth token'),
        placeholder: txt('OAuth token *'),
        type: 'password',
      },
      {
        name: 'user_login',
        label: tr('integrations.providers.yandex.fields.user_login'),
        placeholder: txt('User Login'),
        required: false,
      },
      {
        name: 'client_id',
        label: txt('Client ID'),
        placeholder: txt('Client ID'),
        required: false,
      },
      {
        name: 'client_secret',
        label: txt('Client Secret'),
        placeholder: txt('Client Secret'),
        type: 'password',
        required: false,
      },
    ],
  },
  {
    id: 'atlassian',
    title: txt('Atlassian'),
    description: txt('Confluence / Jira.'),
    logo: { label: txt('A') },
    fields: [
      {
        name: 'domain',
        label: tr('integrations.providers.atlassian.fields.domain'),
        placeholder: txt('Domain (your-domain.atlassian.net) *'),
      },
      {
        name: 'api_token',
        label: txt('API Token'),
        placeholder: txt('API Token *'),
        type: 'password',
        minLength: 12,
      },
    ],
  },
  {
    id: 'trello',
    title: txt('Trello'),
    logo: { label: txt('T') },
    fields: [
      {
        name: 'api_key',
        label: txt('API Key'),
        placeholder: txt('API Key *'),
      },
      {
        name: 'token',
        label: txt('User Token'),
        placeholder: txt('User Token *'),
        type: 'password',
      },
    ],
  },
  {
    id: 'bitrix24',
    title: txt('Bitrix24'),
    logo: { label: txt('B') },
    fields: [
      {
        name: 'access_token',
        label: txt('Access Token'),
        placeholder: txt('Access Token *'),
        type: 'password',
      },
      {
        name: 'refresh_token',
        label: txt('Refresh Token'),
        placeholder: txt('Refresh Token'),
        type: 'password',
        required: false,
      },
      {
        name: 'host',
        label: txt('Host'),
        placeholder: txt('Host'),
        required: false,
      },
      {
        name: 'user_id',
        label: txt('User ID'),
        placeholder: txt('User Id'),
        valueType: 'number',
        pattern: { value: /^\d+$/, message: 'Только цифры' },
        required: false,
      },
    ],
  },
  {
    id: 'amo_crm',
    title: txt('amoCRM'),
    logo: { label: txt('A') },
    fields: [
      {
        name: 'access_token',
        label: txt('Access Token'),
        placeholder: txt('Access Token *'),
        type: 'password',
      },
      {
        name: 'refresh_token',
        label: txt('Refresh Token'),
        placeholder: txt('Refresh Token'),
        type: 'password',
        required: false,
      },
      {
        name: 'token_type',
        label: txt('Token Type'),
        placeholder: txt('Token Type'),
        required: false,
      },
      {
        name: 'expires_in',
        label: txt('Expires In'),
        placeholder: txt('Expires In'),
        valueType: 'number',
        required: false,
        pattern: { value: /^\d+$/, message: 'Только цифры' },
      },
      {
        name: 'ext_expires_in',
        label: txt('Ext Expires In'),
        placeholder: txt('Ext Expires In'),
        valueType: 'number',
        required: false,
        pattern: { value: /^\d+$/, message: 'Только цифры' },
      },
      {
        name: 'host',
        label: txt('Host'),
        placeholder: txt('Host*'),
      },
    ],
  },
] as const satisfies readonly IntegrationProviderConfig[];
