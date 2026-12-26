import { z } from 'zod';
import { gitHubScanPath, scanId } from './githubScanIdentity';

const lunaFindingId = z.string().regex(/^(?:advisory-[1-9]\d{0,2}|advisory-all)$/);
const lunaSourceId = z.string().regex(/^(?:advisory-[1-9]\d{0,2}|secret-[1-9]\d{0,2}|config-[1-9]\d{0,2})$/);
const lunaVersion = z.string().min(1).max(160);
const lunaBinding = { scanId, findingId: lunaFindingId, reportVersion: lunaVersion };
const lunaExplanation = z
  .array(
    z
      .string()
      .min(1)
      .max(2000)
      .refine((value) => value.trim().length > 0),
  )
  .min(1)
  .max(12);
const lunaCitations = z.array(z.array(lunaSourceId).min(1).max(20)).min(1).max(12).nullable().optional();
const lunaSelection = z
  .strictObject({
    totalFindings: z.int().nonnegative(),
    selectedFindings: z.int().nonnegative(),
    omittedFindings: z.int().nonnegative(),
  })
  .refine((value) => value.selectedFindings + value.omittedFindings === value.totalFindings);
const lunaExplanationMetadata = {
  citations: lunaCitations,
  findingCount: z.int().nonnegative().nullable().optional(),
  selection: lunaSelection.nullable().optional(),
};
const lunaContext = z.strictObject({
  ...lunaBinding,
  policyVersion: lunaVersion.nullable(),
  estimateMicros: z.int().nonnegative().nullable(),
  remainingMicros: z.int().nonnegative().nullable(),
  admission: z.enum(['unavailable', 'fits', 'insufficient', 'policy_fault', 'already-sent']),
  explanation: lunaExplanation.nullable(),
  ...lunaExplanationMetadata,
});
export const lunaIntent = z.strictObject({
  intent: z.literal('explicit'),
  reportVersion: lunaVersion,
  consent: z.strictObject({ accepted: z.literal(true), policyVersion: lunaVersion }),
});
const lunaReply = z.strictObject({
  ...lunaBinding,
  explanation: lunaExplanation,
  ...lunaExplanationMetadata,
});

export type GitHubLunaContext = z.infer<typeof lunaContext>;
export type GitHubLunaIntent = z.infer<typeof lunaIntent>;
type LunaResponse = GitHubLunaContext | z.infer<typeof lunaReply>;

export function lunaPath(id: string, findingId: string) {
  return `${gitHubScanPath(id)}/luna/${lunaFindingId.parse(findingId)}`;
}

function checkLunaExplanation(response: LunaResponse) {
  const { findingId, explanation, citations } = response;

  if (findingId === 'advisory-all' && explanation && !citations) {
    throw new Error('Получено объяснение полного отчёта без ссылок на находки.');
  }

  if (citations && citations.length !== (explanation?.length ?? 0)) {
    throw new Error('Получено объяснение с несовпадающим числом ссылок на находки.');
  }

  const { findingCount, selection } = response;

  if (findingId !== 'advisory-all') {
    if (findingCount !== undefined || selection !== undefined) {
      throw new Error('Получены сведения о полном отчёте для одной находки.');
    }

    return;
  }

  if (typeof findingCount !== 'number' || !Number.isSafeInteger(findingCount) || findingCount < 0) {
    throw new Error('Получено объяснение полного отчёта без числа находок.');
  }

  if (selection && (selection.totalFindings !== findingCount || selection.selectedFindings > findingCount)) {
    throw new Error('Получены несогласованные сведения о выборке находок.');
  }
}

function matchesFinding(response: LunaResponse, id: string, findingId: string) {
  return response.scanId === id && response.findingId === findingId;
}

export function parseLunaContext(value: unknown, id: string, findingId: string) {
  const context = lunaContext.parse(value);

  if (!matchesFinding(context, id, findingId)) {
    throw new Error('Получены условия Luna для другой находки.');
  }

  checkLunaExplanation(context);

  return context;
}

export function parseLunaReply(value: unknown, id: string, findingId: string, reportVersion: string) {
  const reply = lunaReply.parse(value);

  if (!matchesFinding(reply, id, findingId) || reply.reportVersion !== reportVersion) {
    throw new Error('Получено объяснение Luna для другой находки или версии отчёта.');
  }

  checkLunaExplanation(reply);

  return reply;
}
