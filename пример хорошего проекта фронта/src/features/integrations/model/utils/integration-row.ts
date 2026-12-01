import i18n from '@/shared/config/i18n/i18n';

import type { ProjectIntegrationDefinition } from '../types/integration';

interface ResolveIntegrationPrimaryLabelParams {
  readOnly: boolean;
  isEditing: boolean;
  isSubmitting: boolean;
  isSaving: boolean;
}

interface ResolveIntegrationStatusMessageParams {
  isChecking: boolean;
  isError?: boolean;
  errorMessage?: string;
}

export const hasIntegrationInitialData = (
  defaultValues: ProjectIntegrationDefinition['initialValues'],
  providerExists?: boolean,
): boolean => {
  if (!providerExists) {
    return Object.values(defaultValues ?? {}).some((value) => Boolean(String(value ?? '').trim()));
  }

  return providerExists;
};

export const resolveIntegrationPrimaryLabel = ({
  readOnly,
  isEditing,
  isSubmitting,
  isSaving,
}: ResolveIntegrationPrimaryLabelParams): string => {
  if (readOnly) {
    return '';
  }

  if (!isEditing) {
    return i18n.t('integrations.actions.edit', { ns: 'project', defaultValue: 'Редактировать' });
  }

  if (isSubmitting || isSaving) {
    return i18n.t('integrations.actions.saving', { ns: 'project', defaultValue: 'Сохранение...' });
  }

  return i18n.t('integrations.actions.save', { ns: 'project', defaultValue: 'Сохранить' });
};

export const resolveIntegrationStatusMessage = ({
  isChecking,
  isError,
  errorMessage,
}: ResolveIntegrationStatusMessageParams): string | null => {
  if (isChecking) {
    return i18n.t('integrations.status.checking', {
      ns: 'project',
      defaultValue: 'Проверяем подключение...',
    });
  }

  if (!isError) {
    return null;
  }

  return (
    errorMessage ??
    i18n.t('integrations.status.error', {
      ns: 'project',
      defaultValue: 'Не удалось проверить подключение.',
    })
  );
};
