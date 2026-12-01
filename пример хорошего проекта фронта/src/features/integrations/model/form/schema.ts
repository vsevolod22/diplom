import { z } from 'zod/v4';

import {
  amoCRMCredRequestDTOSchema,
  atlassianCredRequestDTOSchema,
  bitrix24CredRequestDTOSchema,
  trelloCredRequestDTOSchema,
  yandexCredRequestDTOSchema,
} from '@/shared/api/kubb/zod';
import i18n from '@/shared/config/i18n/i18n';
import {
  ProjectIntegrationInitialValues,
  IntegrationProvider,
  CredentialIntegrationProvider,
  ProjectIntegrationFieldDefinition,
  ProjectIntegrationDefinition,
} from '../types/integration';

// RHF редактирует строковые значения, а submit-слой уже преобразует их в transport-типы.
export type ProjectIntegrationFormValues = ProjectIntegrationInitialValues;
export type ProjectIntegrationSubmitValue = string | number | undefined;
export type ProjectIntegrationSubmitValues = Record<string, ProjectIntegrationSubmitValue>;
type ProjectIntegrationTransportFieldSchema = z.ZodTypeAny;

const MIN_PASSWORD_LENGTH = 8;

const integrationTransportSchemaByProvider = {
  amo_crm: amoCRMCredRequestDTOSchema,
  atlassian: atlassianCredRequestDTOSchema,
  bitrix24: bitrix24CredRequestDTOSchema,
  trello: trelloCredRequestDTOSchema,
  yandex: yandexCredRequestDTOSchema,
} satisfies Record<CredentialIntegrationProvider, z.ZodObject>;

const emailValueSchema = z.email({ error: i18n.t('project:integrations.validation.email') });
const urlValueSchema = z.url({ error: i18n.t('project:integrations.validation.url') });

// Пароль без явного minLength получает базовое ограничение по умолчанию.
const getFieldMinLength = (field: ProjectIntegrationFieldDefinition): number | undefined => {
  if (typeof field.minLength === 'number') {
    return field.minLength;
  }

  return field.type === 'password' ? MIN_PASSWORD_LENGTH : undefined;
};

// Проверяет string-поля формы до передачи значения в transport schema.
const addStringFieldIssues = (
  value: string,
  field: ProjectIntegrationFieldDefinition,
  ctx: z.RefinementCtx,
): void => {
  const minLength = getFieldMinLength(field);

  if (value === '') {
    if (field.required === false) {
      return;
    }

    if (typeof minLength === 'number' && minLength > 0) {
      ctx.addIssue({
        code: 'custom',
        message:
          field.minLengthMessage ?? i18n.t('project:integrations.validation.min', { count: minLength }),
      });
      return;
    }

    ctx.addIssue({
      code: 'custom',
      message: i18n.t('project:integrations.validation.required'),
    });
    return;
  }

  if (field.type === 'email' && !emailValueSchema.safeParse(value).success) {
    ctx.addIssue({
      code: 'custom',
      message: i18n.t('project:integrations.validation.email'),
    });
  }

  if (field.type === 'url' && !urlValueSchema.safeParse(value).success) {
    ctx.addIssue({
      code: 'custom',
      message: i18n.t('project:integrations.validation.url'),
    });
  }

  if (field.pattern && !field.pattern.value.test(value)) {
    ctx.addIssue({
      code: 'custom',
      message: field.pattern.message ?? i18n.t('project:integrations.validation.invalid'),
    });
  }

  if (typeof minLength === 'number' && value.length < minLength) {
    ctx.addIssue({
      code: 'custom',
      message: field.minLengthMessage ?? i18n.t('project:integrations.validation.min', { count: minLength }),
    });
  }
};

// Финально валидирует уже преобразованное значение через generated Kubb schema.
const parseTransportFieldValue = <TValue extends ProjectIntegrationSubmitValue>(
  value: TValue,
  transportFieldSchema: ProjectIntegrationTransportFieldSchema,
  ctx: z.RefinementCtx,
): TValue => {
  const result = transportFieldSchema.safeParse(value);

  if (result.success) {
    return result.data as TValue;
  }

  for (const issue of result.error.issues) {
    ctx.addIssue({
      code: 'custom',
      message: issue.message,
    });
  }

  return z.NEVER as TValue;
};

// Строит схему для строковых полей с trim и optional-поведением.
const createStringFieldSchema = (
  field: ProjectIntegrationFieldDefinition,
  transportFieldSchema: ProjectIntegrationTransportFieldSchema,
) =>
  z
    .string()
    .trim()
    .superRefine((value, ctx) => {
      addStringFieldIssues(value, field, ctx);
    })
    .transform((value, ctx) =>
      parseTransportFieldValue(
        value === '' && field.required === false ? undefined : value,
        transportFieldSchema,
        ctx,
      ),
    );

// Строит схему для числовых полей, которые RHF редактирует как строки.
const createNumberFieldSchema = (
  field: ProjectIntegrationFieldDefinition,
  transportFieldSchema: ProjectIntegrationTransportFieldSchema,
) =>
  z
    .string()
    .trim()
    .superRefine((value, ctx) => {
      if (value === '') {
        if (field.required !== false) {
          ctx.addIssue({
            code: 'custom',
            message: i18n.t('project:integrations.validation.required'),
          });
        }
        return;
      }

      if (field.pattern && !field.pattern.value.test(value)) {
        ctx.addIssue({
          code: 'custom',
          message: field.pattern.message ?? i18n.t('project:integrations.validation.invalid'),
        });
      }
    })
    .transform((value, ctx) =>
      parseTransportFieldValue(value === '' ? undefined : Number(value), transportFieldSchema, ctx),
    );

// Выбирает transport schema конкретного поля по провайдеру и типу значения.
const createProjectIntegrationFieldSchema = (
  field: ProjectIntegrationFieldDefinition,
  provider: IntegrationProvider,
): z.ZodType => {
  if (provider === 'yandex_calendar') {
    return z.string().trim();
  }

  const transportShape = integrationTransportSchemaByProvider[provider].shape as Record<
    string,
    ProjectIntegrationTransportFieldSchema
  >;
  const transportFieldSchema = transportShape[field.name];

  if (!transportFieldSchema) {
    return z.string().trim();
  }

  if (field.valueType === 'number') {
    return createNumberFieldSchema(field, transportFieldSchema);
  }

  return createStringFieldSchema(field, transportFieldSchema);
};

// Создаёт полную Zod schema для строки интеграции.
export const createProjectIntegrationFormSchema = (
  definition: Pick<ProjectIntegrationDefinition, 'id' | 'fields'>,
) => {
  const shape: Record<string, z.ZodType> = {};

  for (const field of definition.fields) {
    shape[field.name] = createProjectIntegrationFieldSchema(field, definition.id);
  }

  return z.object(shape);
};

// Готовит полное defaultValues-состояние формы без undefined-полей.
export const buildProjectIntegrationDefaultValues = (
  fields: ProjectIntegrationFieldDefinition[],
  initialValues?: ProjectIntegrationInitialValues,
): ProjectIntegrationFormValues =>
  fields.reduce<ProjectIntegrationFormValues>((acc, field) => {
    acc[field.name] = initialValues?.[field.name] ?? '';
    return acc;
  }, {});

// Возвращает RHF-friendly слепок после успешного submit, сохраняя строковый формат полей.
export const buildProjectIntegrationFormValues = (
  fields: ProjectIntegrationFieldDefinition[],
  values: ProjectIntegrationSubmitValues,
): ProjectIntegrationFormValues =>
  fields.reduce<ProjectIntegrationFormValues>((acc, field) => {
    const value = values[field.name];
    acc[field.name] = value == null ? '' : String(value);
    return acc;
  }, {});
