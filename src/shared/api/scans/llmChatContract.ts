import { z } from 'zod';
import {
  chatContextSelectionSchema,
  scannerDisclosureData,
  validScannerDisclosure,
  freeProfileSchema,
  openAiDisclosureSchema,
  openAiReadinessShape,
  validOpenAiReadiness,
  OPENAI_COST_BASIS,
  MODULEAPI_COST_BASIS,
  moduleApiDisclosureSchema,
  moduleApiReadinessShape,
  validModuleApiReadiness,
  publicChatMetadataShape,
  publicReadinessShape,
  providerFailureSchema,
  validProviderError,
  type ProviderErrorCode,
  type ProviderFailure,
  validPublicChatMetadata,
  validPublicReadiness,
} from './llmPublicContract';
import { publicSafeFinding } from './llmFindingContract';
import { vulnerabilityIdentifierKind } from './publicVulnerabilityIdentifiers';
import { serializedBytes, utf8Bytes } from './vulnAdvisory';

const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const chatGrantRevisionSchema = z
  .string()
  .length(32)
  .regex(/^[a-f0-9]{32}$/);
export const chatConsentInputSchema = z.strictObject({
  accepted: z.literal(true),
  policyVersion: hash,
  grantRevision: chatGrantRevisionSchema.optional(),
});
const uuid = z.string().regex(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/);
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const chatBindingSchema = z.strictObject({
  scanId: uuid,
  digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
  platform: z.enum(['linux/amd64', 'source']),
  reportVersion: hash,
});
export type ChatBinding = z.infer<typeof chatBindingSchema>;
export const sameChatBinding = (a: ChatBinding, b: ChatBinding) =>
  a.scanId === b.scanId &&
  a.digest === b.digest &&
  a.platform === b.platform &&
  a.reportVersion === b.reportVersion;

// Mirror server/api/src/llm/chat-source-budget.ts: unchanged aggregate and wire
// limits, full source objects. The largest fixed citation frame leaves this exact
// byte budget for its source, including the terminating newline.
const budgetUuid = '00000000-0000-0000-0000-000000000000';
export const CHAT_SOURCE_BUDGET = Object.freeze({
  revision: 'immutable-full-citations-aggregate-v2',
  citationBytes:
    8192 -
    (serializedBytes({
      v: 1,
      deliveryMode: 'validated-completed-reply',
      nativeProviderStream: false,
      scanId: budgetUuid,
      digest: `sha256:${'0'.repeat(64)}`,
      platform: 'linux/amd64',
      reportVersion: '0'.repeat(64),
      epoch: budgetUuid,
      revision: Number.MAX_SAFE_INTEGER,
      mutationId: budgetUuid,
      turnId: budgetUuid,
      type: 'citation',
      seq: 51,
      index: 31,
      source: null,
    }) -
      4 +
      1),
  sourcesBytes: 32 * 2048,
});

// Match the actual conservative server text boundary, including UTF-8 rather than JS length.
export function validChatText(value: string, limit = 2048) {
  return (
    !!value.trim() &&
    utf8Bytes(value) <= limit &&
    // eslint-disable-next-line no-control-regex
    !/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ud800-\udfff<>]|CANARY|[a-z][a-z0-9+.-]*:\/\/|javascript:|data:|file:|www\.|[A-Za-z0-9_+/=-]{40,}|\b(?:Bearer|password|api[_-]?key|token|secret)\s*[:=]|\b(?:sk-|sk-or-|AKIA)[A-Za-z0-9_-]+/iu.test(
      value,
    )
  );
}
// Only user questions may contain web addresses. Check the original byte count and
// keep the secret, markup and control-character filters on the rest of each URL.
export function validChatQuestion(value: string) {
  if (utf8Bytes(value) > 2048 || /\b(?:https?:\/\/|www\.)[^/\s?#]*@/iu.test(value)) {
    return false;
  }

  return validChatText(value.replace(/\b(?:https?:\/\/|www\.)/giu, 'URL '));
}

const text = (limit: number) => z.string().refine((v) => validChatText(v, limit));
const githubAdvisoryId = z.string().regex(/^(?:CVE-\d{4}-\d{4,12}|GHSA-[a-z0-9]{4}(?:-[a-z0-9]{4}){2})$/i);
const githubPackageName = z.string().regex(/^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/i);
const githubPackageVersion = z.string().regex(/^[0-9][a-z0-9._+-]{0,127}$/i);
const githubRuleId = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/i);
const githubLine = z.int().min(1).max(5_000_000).nullable();
// eslint-disable-next-line no-control-regex -- Intentionally reject control characters.
const githubSummaryControls = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;
const githubSummary = z
  .string()
  .min(1)
  .max(400)
  .refine(
    (value) =>
      !githubSummaryControls.test(value) && !/\b(?:https?:\/\/|www\.)\S+/i.test(value) && !/[<>]/.test(value),
  );
const githubAdvisoryFinding = z
  .strictObject({
    check: z.literal('vuln'),
    findingId: z.string().regex(/^advisory-[1-9]\d{0,2}$/),
    severity: z.enum(['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
    advisoryId: githubAdvisoryId,
    reportedFix: z.boolean(),
    packageName: githubPackageName,
    installedVersion: githubPackageVersion,
    fixedVersion: githubPackageVersion.nullable(),
    fixedVersions: z.array(githubPackageVersion).min(2).max(12).optional(),
    summary: githubSummary.optional(),
  })
  .refine(({ reportedFix, fixedVersion, fixedVersions }) => {
    if (fixedVersions === undefined) {
      return reportedFix === (fixedVersion !== null);
    }

    return reportedFix && fixedVersion === null && new Set(fixedVersions).size === fixedVersions.length;
  });
const githubRuleFinding = z
  .strictObject({
    check: z.enum(['secret', 'config']),
    findingId: z.string().regex(/^(?:secret|config)-[1-9]\d{0,2}$/),
    severity: z.literal('UNKNOWN'),
    ruleId: githubRuleId,
    line: githubLine,
  })
  .refine((finding) => finding.findingId.startsWith(finding.check === 'secret' ? 'secret-' : 'config-'));
const githubSourceFinding = z.union([githubAdvisoryFinding, githubRuleFinding]);
export const chatSourceSchema = z
  .strictObject({ ...chatBindingSchema.shape, finding: z.union([publicSafeFinding, githubSourceFinding]) })
  .refine(
    ({ finding: f }) =>
      f.check !== 'vuln' ||
      !('cveId' in f) ||
      (vulnerabilityIdentifierKind(f.cveId) === 'cve'
        ? f.identifierKind === undefined || f.identifierKind === 'cve'
        : f.identifierKind === vulnerabilityIdentifierKind(f.cveId) && f.ecosystem === 'deb'),
  )
  .refine((v) => serializedBytes(v) <= CHAT_SOURCE_BUDGET.citationBytes);
const MAX_REPLY_TEXT_BYTES = 16384;
const MAX_CITATIONS = 32;
const MAX_DELTAS = 17;
const sources = z
  .array(chatSourceSchema)
  .max(MAX_CITATIONS)
  .refine(
    (v) => v.reduce((sum, source) => sum + serializedBytes(source), 0) <= CHAT_SOURCE_BUDGET.sourcesBytes,
  )
  .refine((v) => new Set(v.map((s) => s.finding.findingId)).size === v.length);
export const chatReplySchema = z
  .strictObject({
    ...chatBindingSchema.shape,
    kind: z.literal('hypothesis'),
    text: text(MAX_REPLY_TEXT_BYTES),
    sources: sources.refine((v) => v.length > 0),
  })
  .refine((v) => v.sources.every((s) => sameChatBinding(s, v)));
const paidReceiptFields = {
  input: count.positive(),
  output: count.max(4096),
  costMicros: count.positive(),
};
export const chatReceiptSchema = z.discriminatedUnion('source', [
  z.strictObject({
    input: count,
    output: count.max(4096),
    costMicros: z.literal(0),
    source: z.literal('server-validated-provider-reported-not-invoice'),
  }),
  z.strictObject({ ...paidReceiptFields, source: z.literal(OPENAI_COST_BASIS) }),
  z.strictObject({ ...paidReceiptFields, source: z.literal(MODULEAPI_COST_BASIS) }),
]);
const turnBase = {
  id: uuid,
  mutationId: uuid,
  question: z.string().refine(validChatQuestion),
  report: chatBindingSchema,
  createdAt: count,
};
const turn = z.union([
  z
    .strictObject({
      ...turnBase,
      state: z.literal('completed'),
      reply: chatReplySchema,
      usage: chatReceiptSchema.optional(),
    })
    .refine((v) => sameChatBinding(v.reply, v.report)),
  z.strictObject({ ...turnBase, state: z.enum(['pending', 'failed', 'cancelled', 'interrupted']) }),
]);
const decision = z
  .strictObject({
    id: uuid,
    mutationId: uuid,
    kind: z.literal('user-decision'),
    text: text(2048),
    report: chatBindingSchema,
    sources,
  })
  .refine((v) => v.sources.every((s) => sameChatBinding(s, v.report)));

function historySourceCount(entry: z.infer<typeof turn> | z.infer<typeof decision>) {
  if ('sources' in entry) {
    return entry.sources.length;
  }

  return entry.state === 'completed' ? entry.reply.sources.length : 0;
}

export const chatHistorySchema = z
  .strictObject({
    ...chatBindingSchema.shape,
    epoch: uuid,
    revision: count,
    turns: z.array(turn).max(256),
    decisions: z.array(decision).max(128),
    pending: z.strictObject({ turnId: uuid, state: z.literal('pending') }).nullable(),
    retention: z.literal(
      'Confirmed history persists until separately authorized operator lifecycle; no automatic expiry or reset.',
    ),
  })
  .refine((v) => {
    const entries = [...v.turns, ...v.decisions];
    const pending = v.turns.filter((t) => t.state === 'pending');

    return (
      entries.every((e) => e.report.scanId === v.scanId) &&
      new Set(entries.map((e) => e.id)).size === entries.length &&
      new Set(entries.map((e) => e.mutationId)).size === entries.length &&
      pending.length === (v.pending ? 1 : 0) &&
      (!v.pending || pending[0].id === v.pending.turnId) &&
      entries.reduce((n, entry) => n + historySourceCount(entry), 0) <= 4096
    );
  });
const LEGACY_CHAT_SENT_DATA =
  'Cleaned question, all user history/accepted decisions and selected findings with complete coverage.';
export const PUBLIC_CHAT_SENT_DATA =
  'Cleaned question, all retained user questions and accepted decisions, cited sources including from earlier reports, selected prior assistant replies, and selected current findings with complete coverage.';
const chatDisclosureFields = {
  sentData: z.enum([LEGACY_CHAT_SENT_DATA, PUBLIC_CHAT_SENT_DATA]),
  localRetention: z.literal(
    'Durable owner+scan history until separately authorized operator lifecycle; capacity can refuse; context cache only, not output cache.',
  ),
};
const openAiChatDisclosure = z.discriminatedUnion('monetaryLimit', [
  openAiDisclosureSchema.options[0].extend(chatDisclosureFields),
  openAiDisclosureSchema.options[1].extend(chatDisclosureFields),
]);
const moduleApiChatDisclosure = z.discriminatedUnion('monetaryLimit', [
  moduleApiDisclosureSchema.options[0].extend(chatDisclosureFields),
  moduleApiDisclosureSchema.options[1].extend(chatDisclosureFields),
]);
const disclosure = z
  .strictObject({
    provider: z.literal('OpenRouter'),
    model: z.enum(['apodex/apodex-1.1-mini:free', 'dots-studio/dots-3-note-preview:free']),
    providers: z.tuple([z.enum(['novita/bf16', 'atlas-cloud/fp8'])]),
    region: z.literal('global'),
    retention: z.enum(['no-storage', 'no-training']),
    operatorApprovedRouting: z.literal(true),
    providerComplianceNotProvenByDeclaration: z.literal(true),
    requestBudgetUsd: z.literal(0),
    freeOnly: z.literal(true),
    maxPrice: z.strictObject({ prompt: z.literal(0), completion: z.literal(0), request: z.literal(0) }),
    data: scannerDisclosureData,
    ...chatDisclosureFields,
  })
  .refine(
    (v) =>
      freeProfileSchema.safeParse({ model: v.model, providers: v.providers, retention: v.retention })
        .success && validScannerDisclosure(v),
  );
export const chatContextSchema = z
  .strictObject({
    ...chatBindingSchema.shape,
    epoch: uuid,
    revision: count,
    enabled: z.boolean(),
    policyVersion: hash.nullable(),
    requiresSavedConsent: z.literal(true).optional(),
    disclosure: z
      .discriminatedUnion('provider', [disclosure, openAiChatDisclosure, moduleApiChatDisclosure])
      .nullable(),
    requestCostCeilingMicros: count.nullable().optional(),
    limits: z.strictObject({ questionBytes: z.literal(2048), bodyBytes: z.literal(8192) }),
    deliveryMode: z.literal('completed-response'),
    pending: z.boolean(),
    ...publicChatMetadataShape,
  })
  .refine(validPublicChatMetadata)
  .refine((v) =>
    v.enabled
      ? !!v.policyVersion &&
        v.disclosure?.sentData === (v.requiresSavedConsent ? PUBLIC_CHAT_SENT_DATA : LEGACY_CHAT_SENT_DATA)
      : v.policyVersion === null && v.disclosure === null,
  );
export const duplicateSchema = z.strictObject({
  duplicate: z.literal(true),
  id: uuid,
  state: z.enum(['pending', 'completed', 'failed', 'cancelled', 'interrupted']),
  epoch: uuid,
  revision: count,
});
export function chatReceiptMatchesProvider(usage: z.infer<typeof chatReceiptSchema>, context: ChatContext) {
  return (
    !!context.disclosure &&
    usage.source ===
      (context.disclosure.provider === 'OpenAI'
        ? OPENAI_COST_BASIS
        : context.disclosure.provider === 'ModuleAPI'
          ? MODULEAPI_COST_BASIS
          : 'server-validated-provider-reported-not-invoice')
  );
}
const completedResultSchema = z
  .strictObject({
    ...chatBindingSchema.shape,
    epoch: uuid,
    revision: count,
    turnId: uuid,
    deliveryMode: z.enum(['completed-response', 'validated-completed-reply']),
    reply: chatReplySchema,
    usage: chatReceiptSchema,
    ...publicChatMetadataShape,
    contextSelection: chatContextSelectionSchema.optional(),
  })
  .refine(validPublicChatMetadata)
  .refine(
    (v) =>
      v.deliveryMode !== 'completed-response' ||
      !v.reply.sources.some(
        (source) =>
          source.finding.check === 'vuln' &&
          'identifierKind' in source.finding &&
          source.finding.identifierKind !== undefined,
      ) ||
      v.findingCount !== undefined,
  )
  .refine(({ findingCount, contextSelection, reply }) => {
    if (findingCount === undefined) {
      return contextSelection === undefined;
    }

    return (
      !!contextSelection &&
      contextSelection.findings + contextSelection.selectedFindingIds.length === findingCount &&
      reply.sources.every((source) => contextSelection.selectedFindingIds.includes(source.finding.findingId))
    );
  })
  .refine((v) => sameChatBinding(v.reply, v));
export const chatResultSchema = z.union([duplicateSchema, completedResultSchema]);
export const chatReadinessSchema = z.union([
  z.strictObject({ ...chatBindingSchema.shape, ...publicReadinessShape }).refine(validPublicReadiness),
  z.strictObject({ ...chatBindingSchema.shape, ...openAiReadinessShape }).refine(validOpenAiReadiness),
  z.strictObject({ ...chatBindingSchema.shape, ...moduleApiReadinessShape }).refine(validModuleApiReadiness),
]);
export type ChatReadiness = z.infer<typeof chatReadinessSchema>;
export type ChatContext = z.infer<typeof chatContextSchema>;
export type ChatHistory = z.infer<typeof chatHistorySchema>;
export type ChatSource = z.infer<typeof chatSourceSchema>;
export type ChatReply = z.infer<typeof chatReplySchema>;
export type ChatResult = z.infer<typeof chatResultSchema>;
export const chatContextFence = (v: ChatContext) => JSON.stringify(v);

export const CHAT_DELIVERY = Object.freeze({
  lineBytes: 8192,
  totalBytes: 196608,
  frames: 52,
  deltaBytes: 1024,
});
const frameBase = {
  ...chatBindingSchema.shape,
  v: z.literal(1),
  seq: count.max(CHAT_DELIVERY.frames - 1),
  deliveryMode: z.literal('validated-completed-reply'),
  nativeProviderStream: z.literal(false),
  epoch: uuid,
  revision: count,
  mutationId: uuid,
  turnId: uuid,
};
export const chatFrameSchema = z.union([
  z.strictObject({ ...frameBase, type: z.literal('usage'), usage: chatReceiptSchema }),
  z.strictObject({
    ...frameBase,
    type: z.literal('citation'),
    index: count.max(MAX_CITATIONS - 1),
    source: chatSourceSchema,
  }),
  z.strictObject({
    ...frameBase,
    type: z.literal('delta'),
    index: count.max(MAX_DELTAS - 1),
    text: z
      .string()
      .min(1)
      .refine((v) => utf8Bytes(v) <= CHAT_DELIVERY.deltaBytes),
  }),
  z.strictObject({
    ...frameBase,
    type: z.literal('done'),
    outcome: z.literal('completed'),
    kind: z.literal('hypothesis'),
    textBytes: count.max(MAX_REPLY_TEXT_BYTES),
    citationCount: count.min(1).max(MAX_CITATIONS),
    deltaCount: count.min(1).max(MAX_DELTAS),
  }),
  z.strictObject({
    ...frameBase,
    type: z.literal('done'),
    outcome: z.literal('duplicate'),
    state: duplicateSchema.shape.state,
  }),
  z
    .strictObject({
      ...frameBase,
      type: z.literal('error'),
      errorCode: z.enum([
        'LLM_UNAVAILABLE',
        'LLM_PROVIDER_RATE_LIMITED',
        'LLM_PROVIDER_AUTH_FAILED',
        'LLM_PROVIDER_UNAVAILABLE',
      ]),
      providerFailure: providerFailureSchema.optional(),
      receipt: z.enum(['accepted', 'unavailable']),
    })
    .refine(validProviderError),
]);

type ChatFrame = z.infer<typeof chatFrameSchema>;
type FrameOf<T extends ChatFrame['type']> = Extract<ChatFrame, { type: T }>;
type DeliveryFailure = {
  errorCode: 'LLM_UNAVAILABLE' | ProviderErrorCode;
  providerFailure?: ProviderFailure;
};
type ReplyParts = {
  usage: z.infer<typeof chatReceiptSchema> | undefined;
  sources: ChatSource[];
  sourcesBytes: number;
  deltaCount: number;
  textBytes: number;
  text: string;
};

function invalid(): never {
  throw new Error('Invalid chat delivery');
}

function appendCitation(parts: ReplyParts, frame: FrameOf<'citation'>, context: ChatContext) {
  if (
    !parts.usage ||
    parts.deltaCount ||
    frame.index !== parts.sources.length ||
    !sameChatBinding(frame.source, context) ||
    parts.sources.some((s) => s.finding.findingId === frame.source.finding.findingId)
  ) {
    invalid();
  }

  parts.sourcesBytes += serializedBytes(frame.source);

  if (parts.sourcesBytes > CHAT_SOURCE_BUDGET.sourcesBytes) {
    invalid();
  }

  parts.sources.push(frame.source);
}

function appendDelta(parts: ReplyParts, frame: FrameOf<'delta'>) {
  if (!parts.usage || !parts.sources.length || frame.index !== parts.deltaCount++) {
    invalid();
  }

  parts.textBytes += utf8Bytes(frame.text);

  if (parts.textBytes > MAX_REPLY_TEXT_BYTES) {
    invalid();
  }

  parts.text += frame.text;
}

function deliveryFailure(parts: ReplyParts, frame: FrameOf<'error'>, context: ChatContext): DeliveryFailure {
  if ((frame.receipt === 'accepted') !== !!parts.usage || frame.revision !== context.revision + 2) {
    invalid();
  }

  // Classified provider failures carry no answer fragments. Legacy delivery errors can follow partial writes.
  if (frame.errorCode !== 'LLM_UNAVAILABLE' && (parts.sources.length || parts.deltaCount)) {
    invalid();
  }

  return {
    errorCode: frame.errorCode,
    ...(frame.providerFailure ? { providerFailure: frame.providerFailure } : {}),
  };
}

function deliveryResult(parts: ReplyParts, frame: FrameOf<'done'>, context: ChatContext): ChatResult {
  if (frame.outcome === 'duplicate') {
    if (frame.seq !== 0 || frame.revision < context.revision) {
      invalid();
    }

    return duplicateSchema.parse({
      duplicate: true,
      id: frame.turnId,
      state: frame.state,
      epoch: frame.epoch,
      revision: frame.revision,
    });
  }

  if (
    !parts.usage ||
    !parts.deltaCount ||
    frame.textBytes !== parts.textBytes ||
    frame.deltaCount !== parts.deltaCount ||
    frame.citationCount !== parts.sources.length
  ) {
    invalid();
  }

  const reply = chatReplySchema.parse({
    ...contextBinding(context),
    kind: 'hypothesis',
    text: parts.text,
    sources: parts.sources,
  });
  const value = {
    ...contextBinding(context),
    epoch: frame.epoch,
    revision: frame.revision,
    turnId: frame.turnId,
    deliveryMode: frame.deliveryMode,
    reply,
    usage: parts.usage,
  };

  if (serializedBytes(value) > 102400) {
    invalid();
  }

  return chatResultSchema.parse(value);
}

// Frames never reach a renderer. Publication requires clean EOF, whole-reply validation and durable reread.
export function createChatFrameParser(context: ChatContext, mutationId: string) {
  uuid.parse(mutationId);
  let tuple: { turnId: string; revision: number } | undefined;
  let seq = 0;
  let terminal: ChatResult | DeliveryFailure | undefined;
  const parts: ReplyParts = {
    usage: undefined,
    sources: [],
    sourcesBytes: 0,
    deltaCount: 0,
    textBytes: 0,
    text: '',
  };

  function parseNextFrame(raw: unknown) {
    if (terminal || seq >= CHAT_DELIVERY.frames) {
      invalid();
    }

    const frame = chatFrameSchema.parse(raw);

    if (
      frame.seq !== seq++ ||
      !sameChatBinding(frame, context) ||
      frame.epoch !== context.epoch ||
      frame.mutationId !== mutationId
    ) {
      invalid();
    }

    if (tuple && (frame.turnId !== tuple.turnId || frame.revision !== tuple.revision)) {
      invalid();
    }

    tuple ??= { turnId: frame.turnId, revision: frame.revision };

    return frame;
  }

  return {
    accept(raw: unknown) {
      const frame = parseNextFrame(raw);

      switch (frame.type) {
        case 'usage':
          if (
            frame.seq !== 0 ||
            frame.revision !== context.revision + 2 ||
            !chatReceiptMatchesProvider(frame.usage, context)
          ) {
            invalid();
          }

          parts.usage = frame.usage;

          return;
        case 'citation':
          return appendCitation(parts, frame, context);
        case 'delta':
          return appendDelta(parts, frame);
        case 'error':
          terminal = deliveryFailure(parts, frame, context);

          return;
        case 'done':
          terminal = deliveryResult(parts, frame, context);

          return;
      }
    },
    finish() {
      if (!terminal) {
        return invalid();
      }

      return terminal;
    },
    failedReceipt() {
      if (!terminal || !('errorCode' in terminal) || !tuple || !parts.usage) {
        return undefined;
      }

      return { turnId: tuple.turnId, costMicros: parts.usage.costMicros };
    },
  };
}
function contextBinding(value: ChatBinding): ChatBinding {
  return {
    scanId: value.scanId,
    digest: value.digest,
    platform: value.platform,
    reportVersion: value.reportVersion,
  };
}

export function verifiedChatSources(
  reply: ChatReply,
  available: readonly { findingId: string; check: string }[],
) {
  const byId = new Map(available.map((s) => [s.findingId, s.check]));

  return reply.sources.every(
    (s) => sameChatBinding(s, reply) && byId.get(s.finding.findingId) === s.finding.check,
  );
}
