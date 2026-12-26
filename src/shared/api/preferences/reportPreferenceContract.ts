import { z } from 'zod';
import { moduleApiDisclosureSchema, openAiDisclosureSchema } from '../scans/llmPublicContract';

export const REPORT_AUTOMATION_REVISION = 'report-automation-v4-remediation';

// Copy and freeze each level without retaining or freezing caller-owned objects.
const grantFields = { version: z.literal(1), policyVersion: z.string().regex(/^[a-f0-9]{64}$/) };
export const openAiSummaryConsentSchema = z
  .strictObject({ ...grantFields, disclosure: openAiDisclosureSchema })
  .transform((grant) =>
    Object.freeze({
      ...grant,
      disclosure: Object.freeze({
        ...grant.disclosure,
        estimatedPrice: Object.freeze({ ...grant.disclosure.estimatedPrice }),
      }),
    }),
  );
export type OpenAiSummaryConsent = z.infer<typeof openAiSummaryConsentSchema>;

// Independent grant: no migration of a free or OpenAI permission to this recipient.
export const moduleApiSummaryConsentSchema = z
  .strictObject({ ...grantFields, disclosure: moduleApiDisclosureSchema })
  .transform((grant) =>
    Object.freeze({
      ...grant,
      disclosure: Object.freeze({
        ...grant.disclosure,
        estimatedPrice: Object.freeze({ ...grant.disclosure.estimatedPrice }),
      }),
    }),
  );
export type ModuleApiSummaryConsent = z.infer<typeof moduleApiSummaryConsentSchema>;

export type ReportPreferencesInput = Readonly<{
  language: 'original' | 'ru';
  autoSummary: boolean;
  /** Only an explicit action after the exact paid disclosure may populate this grant. */
  openAiSummaryConsent?: OpenAiSummaryConsent;
  moduleApiSummaryConsent?: ModuleApiSummaryConsent;
}>;
export type ReportPreferences = ReportPreferencesInput &
  Readonly<{
    authorized: boolean;
    /** The disclosure/policy version affirmatively saved by this owner, or null when unauthorized. */
    revision: typeof REPORT_AUTOMATION_REVISION | null;
  }>;

const sharedFields = { language: z.enum(['original', 'ru']), autoSummary: z.boolean() };
const inputFields = {
  ...sharedFields,
  openAiSummaryConsent: openAiSummaryConsentSchema.optional(),
  moduleApiSummaryConsent: moduleApiSummaryConsentSchema.optional(),
};

function validGrants({ autoSummary, openAiSummaryConsent, moduleApiSummaryConsent }: ReportPreferencesInput) {
  if (openAiSummaryConsent && moduleApiSummaryConsent) {
    return false;
  }

  return autoSummary || (!openAiSummaryConsent && !moduleApiSummaryConsent);
}

// Stored records are closed; form input may contain additional snapshot fields.
export const preferencesInputSchema = z.object(inputFields).refine(validGrants);
export const standaloneSchema = z
  .strictObject({
    version: z.literal(1),
    automationRevision: z.literal(REPORT_AUTOMATION_REVISION),
    ...inputFields,
  })
  .refine(validGrants);

export const remotePreferencesSchema = z
  .strictObject({
    subject: z.string(),
    ...sharedFields,
    revision: z.literal(REPORT_AUTOMATION_REVISION).nullable(),
  })
  .refine((value) => value.revision !== null || (value.language === 'original' && !value.autoSummary));
export type RemotePreferences = z.infer<typeof remotePreferencesSchema>;
export type RemoteWrite = RemotePreferences & { revision: typeof REPORT_AUTOMATION_REVISION };

export function remoteWrite(subject: string, { language, autoSummary }: ReportPreferencesInput): RemoteWrite {
  return { subject, language, autoSummary, revision: REPORT_AUTOMATION_REVISION };
}

export function sameSharedPreferences(
  value: RemotePreferences,
  expected: Pick<RemotePreferences, 'language' | 'autoSummary' | 'revision'>,
) {
  return (
    value.language === expected.language &&
    value.autoSummary === expected.autoSummary &&
    value.revision === expected.revision
  );
}

export function parsePreferencesResponse(raw: unknown, subject: string | null, body?: RemoteWrite) {
  const value = remotePreferencesSchema.parse(raw);

  if (value.subject !== subject || (body && !sameSharedPreferences(value, body))) {
    throw new Error('Unexpected preferences response');
  }

  return value;
}
