// Поддерживаемые идентификаторы провайдеров интеграций.
export type CredentialIntegrationProvider = 'yandex' | 'atlassian' | 'trello' | 'bitrix24' | 'amo_crm';
export type IntegrationProvider = CredentialIntegrationProvider | 'yandex_calendar';
export type ProjectIntegrationInitialValues = Record<string, string>;

export type ProjectIntegrationFieldType = 'text' | 'email' | 'password' | 'url' | 'textarea';
export type ProjectIntegrationFieldValueType = 'string' | 'number';

// Описывает UI-конфиг одного поля формы интеграции.
export interface ProjectIntegrationFieldDefinition {
  name: string;
  label: string;
  placeholder?: string;
  type?: ProjectIntegrationFieldType;
  valueType?: ProjectIntegrationFieldValueType;
  required?: boolean;
  helperText?: string;
  fullWidth?: boolean;
  minLength?: number;
  minLengthMessage?: string;
  rows?: number;
  pattern?: {
    value: RegExp;
    message?: string;
  };
}

// Хранит краткие данные логотипа интеграции для строки accordion.
export interface ProjectIntegrationLogo {
  label: string;
  className?: string;
}

// Описывает готовую UI-модель интеграции для вкладки проекта.
export interface ProjectIntegrationDefinition {
  id: IntegrationProvider;
  title: string;
  description?: string;
  fields: ProjectIntegrationFieldDefinition[];
  initialValues?: ProjectIntegrationInitialValues;
  logo?: ProjectIntegrationLogo;
}
