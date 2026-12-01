import type {
  ProjectIntegrationDefinition,
  ProjectIntegrationFieldDefinition,
  ProjectIntegrationInitialValues,
} from '../types/integration';
import {
  INTEGRATION_PROVIDERS,
  type IntegrationProviderConfig,
  type IntegrationProviderFieldConfig,
} from './integration-providers';

// Подставляет project-specific initial values для интеграции, если они предусмотрены конфигом.
const resolveInitialValues = (
  provider: IntegrationProviderConfig,
  projectId: string,
): ProjectIntegrationInitialValues | undefined => {
  if (!provider.initialValues) {
    return undefined;
  }

  return typeof provider.initialValues === 'function'
    ? provider.initialValues({ projectId })
    : provider.initialValues;
};

// Преобразует сырой provider field config в UI-формат, который использует компонент строки.
const resolveFieldDefinition = (
  field: IntegrationProviderFieldConfig,
): ProjectIntegrationFieldDefinition => ({
  ...field,
  label: field.label(),
  placeholder: field.placeholder?.(),
});

// Собирает полное описание интеграции для вкладки проекта.
const resolveProviderDefinition = (
  provider: IntegrationProviderConfig,
  projectId: string,
): ProjectIntegrationDefinition => {
  const title = provider.title();
  const description = provider.description?.();
  const logoLabel = provider.logo?.label();

  return {
    id: provider.id,
    title,
    description,
    logo: provider.logo
      ? {
          ...provider.logo,
          label: logoLabel ?? title.charAt(0),
        }
      : undefined,
    fields: provider.fields.map((field) => resolveFieldDefinition(field)),
    initialValues: resolveInitialValues(provider, projectId),
  };
};

// Возвращает список интеграций проекта в формате, пригодном для рендера UI.
export const getProjectIntegrations = (projectId: string): ProjectIntegrationDefinition[] =>
  INTEGRATION_PROVIDERS.map((provider) => resolveProviderDefinition(provider, projectId));
