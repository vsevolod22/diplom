import { z } from 'zod';
import {
  freeProfileSchema,
  openAiDisclosureSchema,
  moduleApiDisclosureSchema,
  publicChatMetadataShape,
  scannerDisclosureData,
  validPublicChatMetadata,
  validScannerDisclosure,
} from './llmPublicContract';
import { publicSafeFinding } from './llmFindingContract';

const hash = z.string().regex(/^[a-f0-9]{64}$/);
// Deliberately reject control/bidi characters in untrusted display text.
// eslint-disable-next-line no-control-regex
const unsafeDisplayText = /[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/;
const text = z
  .string()
  .min(1)
  .max(2000)
  .refine((value) => !unsafeDisplayText.test(value));
const tuple = {
  scanId: z.string().uuid(),
  digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  platform: z.literal('linux/amd64'),
  reportVersion: hash,
};

const disclosure = z
  .strictObject({
    provider: z.literal('OpenRouter'),
    model: z.string().min(1).max(160),
    providers: z.array(z.string().min(1).max(64)).min(1).max(8),
    region: z.literal('global'),
    retention: z.enum(['no-training', 'no-storage']),
    operatorApprovedRouting: z.literal(true),
    providerComplianceNotProvenByDeclaration: z.literal(true),
    requestBudgetUsd: z.number().finite().nonnegative().max(1),
    data: scannerDisclosureData,
    freeOnly: z.boolean().optional(),
    maxPrice: z
      .strictObject({
        prompt: z.number().finite().nonnegative().max(1000),
        completion: z.number().finite().nonnegative().max(1000),
        request: z.number().finite().nonnegative().nullable(),
      })
      .optional(),
  })
  .refine(
    (policy) =>
      policy.freeOnly !== true ||
      (policy.requestBudgetUsd === 0 &&
        policy.maxPrice?.prompt === 0 &&
        policy.maxPrice.completion === 0 &&
        policy.maxPrice.request === 0 &&
        freeProfileSchema.safeParse({
          model: policy.model,
          providers: policy.providers,
          retention: policy.retention,
        }).success),
  )
  .refine(validScannerDisclosure);

export const summaryContextSchema = z
  .strictObject({
    ...tuple,
    enabled: z.boolean(),
    unavailableReason: z.literal('LLM_SUMMARY_UNSUPPORTED_REPORT').optional(),
    summaryResultRead: z.boolean().optional(),
    policyVersion: hash.nullable(),
    disclosure: z
      .discriminatedUnion('provider', [disclosure, openAiDisclosureSchema, moduleApiDisclosureSchema])
      .nullable(),
    ...publicChatMetadataShape,
  })
  .refine(validPublicChatMetadata)
  .refine((value) =>
    value.enabled
      ? value.policyVersion !== null && value.disclosure !== null
      : value.policyVersion === null && value.disclosure === null,
  )
  .refine(
    (value) =>
      value.unavailableReason === undefined ||
      (!value.enabled &&
        value.policyVersion === null &&
        value.disclosure === null &&
        value.summaryResultRead !== true),
  );

const findingId = z.string().regex(/^(?:secret-\d{1,6}-\d{1,6}|vuln-[a-f0-9]{64}|sha256:[a-f0-9]{64})$/);
const summaryContextSelectionSchema = z
  .strictObject({
    totalFindings: z.number().int().min(1).max(1000),
    selectedFindings: z.number().int().min(1).max(1000),
    omittedFindings: z.number().int().min(0).max(1000),
    strategy: z.literal('all-critical-and-unknown-then-severity'),
    selectedFindingIds: z
      .array(findingId)
      .min(1)
      .max(1000)
      .refine((ids) => new Set(ids).size === ids.length),
  })
  .refine(
    (selection) =>
      selection.selectedFindings === selection.selectedFindingIds.length &&
      selection.selectedFindings + selection.omittedFindings === selection.totalFindings,
  );

export const summaryReplySchema = z
  .strictObject({
    ...tuple,
    hypotheses: z
      .array(
        z.strictObject({
          kind: z.literal('hypothesis'),
          text,
          citations: z
            .array(findingId)
            .min(1)
            .max(20)
            .refine((ids) => new Set(ids).size === ids.length),
        }),
      )
      .min(1)
      .max(12),
    // Exact technical details come from server facts, never from generated prose.
    scannerFacts: z
      .array(
        z.union([
          // Earlier summary DTOs carried only these three fields.
          z.strictObject({
            findingId,
            check: z.enum(['secret', 'vuln', 'config']),
            severity: z.string().max(20),
          }),
          publicSafeFinding,
        ]),
      )
      .max(1000),
    ...publicChatMetadataShape,
    contextSelection: summaryContextSelectionSchema.optional(),
  })
  .refine(validPublicChatMetadata)
  .refine((reply) => {
    // Legacy replies have no public metadata. A native public reply carries the whole group,
    // while scannerFacts contains only cited rows from the selected subset, not all findings.
    if (reply.findingCount === undefined) {
      return reply.contextSelection === undefined;
    }

    const selection = reply.contextSelection;

    if (!selection || selection.totalFindings !== reply.findingCount) {
      return false;
    }

    const selected = new Set(selection.selectedFindingIds);
    const cited = new Set(reply.hypotheses.flatMap((paragraph) => paragraph.citations));
    const facts = new Set(reply.scannerFacts.map((fact) => fact.findingId));

    if (
      facts.size !== reply.scannerFacts.length ||
      facts.size !== cited.size ||
      [...cited].some((id) => !selected.has(id) || !facts.has(id))
    ) {
      return false;
    }

    return reply.scannerFacts.every(
      (fact) => cited.has(fact.findingId) && publicSafeFinding.safeParse(fact).success,
    );
  });

export type SummaryContext = z.infer<typeof summaryContextSchema>;
export type SummaryIntent = 'automatic' | 'explicit';
export type SummaryReply = z.infer<typeof summaryReplySchema>;

export const contextFence = (value: SummaryContext) => JSON.stringify(value);
export function matchesSummaryTuple(
  value: Pick<SummaryContext, 'scanId' | 'digest' | 'platform' | 'reportVersion'>,
  context: SummaryContext,
) {
  return (
    value.scanId === context.scanId &&
    value.digest === context.digest &&
    value.platform === context.platform &&
    value.reportVersion === context.reportVersion
  );
}
