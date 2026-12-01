import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import Confluence from '@/shared/assets/integration/confluence.svg?react';
import Yandex360Icon from '@/shared/assets/integration/yandex360.svg?react';
import TrelloIcon from '@/shared/assets/integration/trello.svg?react';
import BitrixIcon from '@/shared/assets/integration/bitrix24.svg?react';
import AmoCrmIcon from '@/shared/assets/integration/amocrm.svg?react';
import { AccordionContent, AccordionItem, AccordionTrigger } from '@/shared/ui/Accordion/Accordion';
import {
  buildProjectIntegrationFormValues,
  useProjectIntegrationForm,
} from '@/features/integrations/model/form/project-integrations-form.control';
import type { IntegrationCredsState } from '@/features/integrations/model/hooks/use-integration-creds';
import {
  hasIntegrationInitialData,
  resolveIntegrationPrimaryLabel,
  resolveIntegrationStatusMessage,
} from '@/features/integrations/model/utils/integration-row';
import type {
  CredentialIntegrationProvider,
  ProjectIntegrationDefinition,
} from '@/features/integrations/model/types/integration';
import type { IntegrationIconComponent } from './IntegrationLogo';

import { IntegrationRowActions } from './IntegrationRowActions';
import { IntegrationAutofillTrap } from './IntegrationAutofillTrap';
import { IntegrationRowFields } from './IntegrationRowFields';
import { IntegrationLogo } from './IntegrationLogo';

export interface IntegrationRowProps {
  definition: ProjectIntegrationDefinition;
  providerState: IntegrationCredsState | null;
  onSaved: () => void;
  readOnly?: boolean;
}

const integrationIcons: Record<CredentialIntegrationProvider, IntegrationIconComponent> = {
  atlassian: Confluence,
  yandex: Yandex360Icon,
  trello: TrelloIcon,
  bitrix24: BitrixIcon,
  amo_crm: AmoCrmIcon,
};

/**
 * Отображает строку подключения интеграции с формой credentials и действиями управления.
 * @param definition Описание интеграции и ее полей.
 * @param providerState Состояние подключения и операции сохранения/удаления.
 * @param onSaved Коллбек после успешного сохранения или отключения.
 * @param readOnly Флаг режима без редактирования.
 * @returns Accordion-строку для управления интеграцией проекта.
 */
export const IntegrationRow = ({
  definition,
  providerState,
  onSaved,
  readOnly = false,
}: IntegrationRowProps) => {
  const { t } = useTranslation('project');
  const IconComponent = integrationIcons[definition.id as CredentialIntegrationProvider];
  const { defaultValues, form } = useProjectIntegrationForm(definition);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isValid, isSubmitting },
  } = form;
  const providerExists = providerState?.exists ?? false;
  const isProviderChecking = providerState?.isChecking ?? false;
  const hasInitialData = hasIntegrationInitialData(defaultValues, providerExists);
  const [isEditing, setIsEditing] = useState(() => !hasInitialData && !readOnly);

  useEffect(() => {
    reset(defaultValues, { keepDirty: false });
    setIsEditing(!hasInitialData && !readOnly);
  }, [defaultValues, hasInitialData, readOnly, reset]);

  useEffect(() => {
    if (!isProviderChecking && !readOnly) {
      setIsEditing(!providerExists);
    }
  }, [isProviderChecking, providerExists, readOnly]);

  const submitForm = handleSubmit(async (values) => {
    if (providerState) {
      const success = await providerState.saveCreds(values);
      if (success) {
        reset(buildProjectIntegrationFormValues(definition.fields, values), { keepDirty: false });
        setIsEditing(false);
        onSaved();
      }
      return;
    }

    reset(buildProjectIntegrationFormValues(definition.fields, values), { keepDirty: false });
    setIsEditing(false);
    onSaved();
  });

  const handleDelete = async () => {
    if (!providerState) return;

    const success = await providerState.deleteCreds();

    if (success) {
      reset(defaultValues, { keepDirty: false });
      setIsEditing(true);
    }
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isEditing) {
      setIsEditing(true);
      return;
    }
    void submitForm();
  };

  const isSaving = Boolean(providerState?.isSaving);
  const isButtonDisabled = readOnly || (isEditing && (!isDirty || !isValid || isSubmitting || isSaving));
  const isDeleteDisabled = readOnly || Boolean(providerState?.isDeleting) || isSaving;

  const primaryLabel = resolveIntegrationPrimaryLabel({
    readOnly,
    isEditing,
    isSubmitting,
    isSaving,
  });

  const statusMessage = resolveIntegrationStatusMessage({
    isChecking: isProviderChecking,
    isError: providerState?.isError,
    errorMessage: providerState?.errorMessage,
  });

  return (
    <AccordionItem
      value={definition.id}
      className="rounded-3xl border-none md:bg-fill-primary/95 md:light:bg-[#f6f6f6]"
    >
      <AccordionTrigger
        className="px-1 hover:no-underline focus-visible:no-underline"
        chevronDirection="right"
      >
        <div className="flex w-full items-center justify-between gap-3 pr-2">
          <div className="flex items-center gap-3">
            <IntegrationLogo
              label={definition.logo?.label ?? definition.title.charAt(0)}
              className={definition.logo?.className}
              icon={IconComponent}
            />
            <div className="flex flex-col gap-0.5">
              <p className="font-inter font-semibold text-base text-text-quaternary leading-6 md:text-lg">
                {definition.title}
              </p>
              {definition.description ? (
                <p className="text-sm text-text-secondary">{definition.description}</p>
              ) : null}
              {statusMessage ? (
                <p className={providerState?.isError ? 'text-sm text-danger' : 'text-sm text-text-secondary'}>
                  {statusMessage}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </AccordionTrigger>

      <AccordionContent className="border-fill-tertiary/40 border-t px-4 pt-4 pb-5 md:px-6 md:pb-6">
        <form className="flex flex-col gap-4" onSubmit={handleFormSubmit} autoComplete="off">
          <IntegrationAutofillTrap integrationId={definition.id} />

          {!providerExists ? (
            <IntegrationRowFields
              definitionId={definition.id}
              fields={definition.fields}
              errors={errors}
              register={register}
              isEditing={isEditing}
              readOnly={readOnly}
            />
          ) : null}
          {providerState?.isError ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  void providerState.refetchExists();
                }}
                className="text-sm text-text-secondary underline underline-offset-2"
              >
                {t('actions.retry', { defaultValue: 'Повторить' })}
              </button>
            </div>
          ) : null}
          <IntegrationRowActions
            readOnly={readOnly}
            isConnected={providerExists}
            isDeleteDisabled={isDeleteDisabled}
            onDelete={handleDelete}
            isButtonDisabled={isButtonDisabled}
            primaryLabel={primaryLabel}
            disconnectLabel={t('integrations.actions.disconnect', { defaultValue: 'Отключить' })}
          />
        </form>
      </AccordionContent>
    </AccordionItem>
  );
};
