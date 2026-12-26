import { z } from 'zod';
import {
  REPORT_AUTOMATION_REVISION,
  moduleApiSummaryConsentSchema,
  openAiSummaryConsentSchema,
  standaloneSchema,
  type RemotePreferences,
  type ReportPreferences,
  type ReportPreferencesInput,
} from './reportPreferenceContract';

const MAX_STORED_LENGTH = 4096;
export const defaults = {
  language: 'original',
  autoSummary: false,
  authorized: false,
  revision: null,
} as const;

const deviceGrantsSchema = z.union([
  z.strictObject({ openAiSummaryConsent: openAiSummaryConsentSchema }),
  z.strictObject({ moduleApiSummaryConsent: moduleApiSummaryConsentSchema }),
]);

function decodeStored<T>(raw: string | null, schema: z.ZodType<T>): T | undefined {
  if (!raw || raw.length > MAX_STORED_LENGTH) {
    return undefined;
  }

  try {
    const parsed = schema.safeParse(JSON.parse(raw));

    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export function decodeStandalone(raw: string | null): ReportPreferences {
  const record = decodeStored(raw, standaloneSchema);

  if (!record) {
    return defaults;
  }

  const { openAiSummaryConsent, moduleApiSummaryConsent, language, autoSummary } = record;

  return {
    ...(openAiSummaryConsent ? { openAiSummaryConsent } : {}),
    ...(moduleApiSummaryConsent ? { moduleApiSummaryConsent } : {}),
    language,
    autoSummary,
    authorized: true,
    revision: REPORT_AUTOMATION_REVISION,
  };
}

export function encodeStandalone(preferences: ReportPreferencesInput) {
  return JSON.stringify({ version: 1, automationRevision: REPORT_AUTOMATION_REVISION, ...preferences });
}

export function withDeviceGrants(value: RemotePreferences, raw: string | null): ReportPreferences {
  if (!value.revision) {
    return defaults;
  }

  return {
    language: value.language,
    autoSummary: value.autoSummary,
    authorized: true,
    revision: value.revision,
    ...decodeStored(raw, deviceGrantsSchema),
  };
}

export function encodeDeviceGrants({
  openAiSummaryConsent,
  moduleApiSummaryConsent,
}: ReportPreferencesInput) {
  if (openAiSummaryConsent) {
    return JSON.stringify({ openAiSummaryConsent });
  }

  return moduleApiSummaryConsent ? JSON.stringify({ moduleApiSummaryConsent }) : null;
}
