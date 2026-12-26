import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { normalizePlain, type AdvisoryAssessment, type AdvisoryV1 } from '../worker/vuln-advisory.js';
import { cleanText } from './history-contract.js';
import { disclosure, publicFreePolicy, type LlmPolicy } from './policy.js';
import { exact, invalidReply } from './response.js';
import type { FailureReason } from './provider-diagnostic.js';
import {
  russianHumanText,
  technicalIdentifiers,
  withoutPreservedIdentifiers,
  withoutRuntimeBrand,
} from './russian-text.js';

export const TRANSLATION = Object.freeze({
  revision: 'selected-advisory-ru-v1',
  bodyBytes: 1024,
  busyMs: 100,
  titleBytes: 512,
  descriptionBytes: 4096,
  replyTitleBytes: 2048,
  replyDescriptionBytes: 16384,
});
export type TranslationBinding = {
  scanId: string;
  digest: string;
  platform: string;
  reportVersion: string;
  findingId: string;
  assessmentIndex: number;
  sourceVersion: string;
};
export type TranslationSource = Pick<AdvisoryAssessment, 'source' | 'provenanceRef' | 'language'>;
export type TranslationText = { title: string | null; description: string | null };
export type TranslationSnapshot = TranslationBinding & { source: TranslationSource; text: TranslationText };
export const invalidTranslationRequest = (): never => {
  throw new BadRequestException({ errorCode: 'LLM_INVALID_REQUEST' });
};
export const translationUnavailable = (): never => {
  throw new ConflictException({ errorCode: 'LLM_TRANSLATION_UNAVAILABLE' });
};
export const translationEnabled = (policy: LlmPolicy | null): policy is LlmPolicy => publicFreePolicy(policy);
const translationVersion = (...parts: unknown[]): string =>
  createHash('sha256')
    .update(JSON.stringify([TRANSLATION.revision, ...parts]))
    .digest('hex');
export const translationPolicy = (policy: LlmPolicy): string =>
  translationVersion(policy.version, 'selected-normalized-text-only', 'ru');
export function translationDisclosure(policy: LlmPolicy) {
  return {
    ...disclosure(policy),
    data: 'Only the selected normalized advisory title and description eligible for translation; no other report metadata, package data, history, raw evidence or credentials. Identifiers within the selected text remain unchanged.',
    // Client automation requires saved account opt-in; server GETs never dispatch.
    targetLanguage: 'ru' as const,
    machineTranslation: true,
    automaticDispatch: 'account-preference' as const,
    persistentTranslationCache: false,
  };
}
export function translationSelection(
  findingId: unknown,
  assessmentIndex: unknown,
): { findingId: string; assessmentIndex: number } {
  if (
    typeof findingId !== 'string' ||
    !/^vuln-[a-f0-9]{64}$/.test(findingId) ||
    typeof assessmentIndex !== 'number' ||
    !Number.isInteger(assessmentIndex) ||
    assessmentIndex < 0 ||
    assessmentIndex > 15
  ) {
    return invalidTranslationRequest();
  }

  return { findingId, assessmentIndex };
}
export function translationQuery(query: unknown) {
  if (
    !exact(query, ['findingId', 'assessmentIndex']) ||
    typeof query.assessmentIndex !== 'string' ||
    !/^(?:[0-9]|1[0-5])$/.test(query.assessmentIndex)
  ) {
    return invalidTranslationRequest();
  }

  return translationSelection(query.findingId, Number(query.assessmentIndex));
}
export function translationRequest(body: unknown) {
  const keys = [
    'reportVersion',
    'findingId',
    'assessmentIndex',
    'sourceVersion',
    'targetLanguage',
    'consent',
  ];

  if (
    (!exact(body, keys) && !exact(body, [...keys, 'intent'])) ||
    body.targetLanguage !== 'ru' ||
    typeof body.reportVersion !== 'string' ||
    !/^[a-f0-9]{64}$/.test(body.reportVersion) ||
    typeof body.sourceVersion !== 'string' ||
    !/^[a-f0-9]{64}$/.test(body.sourceVersion)
  ) {
    return invalidTranslationRequest();
  }

  // Old browser automation omitted intent; only an explicit manual request can bypass saved preferences.
  const intent = Object.hasOwn(body, 'intent') ? body.intent : 'automatic';

  if (intent !== 'automatic' && intent !== 'manual') {
    return invalidTranslationRequest();
  }

  return {
    ...translationSelection(body.findingId, body.assessmentIndex),
    reportVersion: body.reportVersion,
    sourceVersion: body.sourceVersion,
    consent: body.consent,
    intent,
  };
}
function textFailure(value: string, ceiling: number): FailureReason | undefined {
  try {
    if (cleanText(value, ceiling) !== value) {
      return 'unsafe_text';
    }
  } catch {
    return 'unsafe_text';
  }

  if (normalizePlain(value, ceiling).value !== value) {
    return 'not_normalized';
  }

  if (
    /https?:|mailto:|\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\b|\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b/iu.test(
      withoutRuntimeBrand(value),
    )
  ) {
    return 'invalid_link';
  }

  return undefined;
}

function requireAvailableText(text: TranslationText): void {
  if (text.title === null && text.description === null) {
    translationUnavailable();
  }
}

function validSourceField(text: Record<string, unknown>, key: keyof TranslationText, ceiling: number) {
  return text[key] === null || (typeof text[key] === 'string' && !textFailure(text[key], ceiling));
}

function validSourceText(value: unknown): value is TranslationText {
  return (
    exact(value, ['title', 'description']) &&
    validSourceField(value, 'title', TRANSLATION.titleBytes) &&
    validSourceField(value, 'description', TRANSLATION.descriptionBytes)
  );
}

export function checkedTranslationText(value: unknown): TranslationText {
  if (!validSourceText(value)) {
    return invalidTranslationRequest();
  }

  requireAvailableText(value);

  return { title: value.title, description: value.description };
}
function eligible(field: AdvisoryAssessment['title'], ceiling: number): string | null {
  if (
    !['available', 'truncated'].includes(field.state) ||
    field.redacted ||
    field.value === null ||
    textFailure(field.value, ceiling)
  ) {
    return null;
  }

  return field.value;
}

export function selectedTranslation(
  advisory: AdvisoryV1 | undefined,
  assessmentIndex: number,
  cveId: string,
) {
  if (!advisory || advisory.state !== 'available') {
    return translationUnavailable();
  }

  const assessment = advisory.assessments[assessmentIndex];

  if (!assessment) {
    throw new NotFoundException({ errorCode: 'SCAN_NOT_FOUND' });
  }

  const text = {
    title: eligible(assessment.title, TRANSLATION.titleBytes),
    description: eligible(assessment.description, TRANSLATION.descriptionBytes),
  };

  requireAvailableText(text);

  // Version includes the original field states and identity, not just the egress subset.
  const sourceVersion = translationVersion(cveId, assessment);

  return {
    sourceVersion,
    source: {
      source: assessment.source,
      provenanceRef: assessment.provenanceRef,
      language: assessment.language,
    },
    text,
  };
}
export function translationBinding(snapshot: TranslationSnapshot): TranslationBinding {
  return {
    scanId: snapshot.scanId,
    digest: snapshot.digest,
    platform: snapshot.platform,
    reportVersion: snapshot.reportVersion,
    findingId: snapshot.findingId,
    assessmentIndex: snapshot.assessmentIndex,
    sourceVersion: snapshot.sourceVersion,
  };
}
const identifiers = (text: string) =>
  [...new Set(text.match(/\b(?:CVE|TEMP|DLA)-[A-Za-z0-9-]+/gi) ?? [])].sort();

function hasIdentifierMismatch(value: string, original: string): boolean {
  if (JSON.stringify(identifiers(value)) !== JSON.stringify(identifiers(original))) {
    return true;
  }

  const supplied = technicalIdentifiers(original),
    returned = technicalIdentifiers(value);

  return (
    supplied.some((token) => !returned.includes(token)) || returned.some((token) => !supplied.includes(token))
  );
}

function translationFailure(value: string, original: string, ceiling: number): FailureReason | undefined {
  if (Buffer.byteLength(value) > ceiling) {
    return 'limit';
  }

  const failure = textFailure(value, ceiling);

  if (failure) {
    return failure;
  }

  if (/[`*#~[\]{}\\]/u.test(withoutPreservedIdentifiers(value, original))) {
    return 'invalid_markup';
  }

  if (hasIdentifierMismatch(value, original)) {
    return 'identifier_mismatch';
  }

  const prose = withoutPreservedIdentifiers(original, original);

  if (/\p{L}/u.test(prose)) {
    return russianHumanText(value, original) ? undefined : 'not_russian';
  }

  return value === original ? undefined : 'nonprose_changed';
}

function translatedField(
  value: unknown,
  original: string | null,
  ceiling: number,
  phase: 'translation_title' | 'translation_description',
): string | null {
  if (original === null || value === null) {
    return value === original ? null : invalidReply(phase, 'null_mismatch');
  }

  if (typeof value !== 'string') {
    return invalidReply(phase, 'invalid_type');
  }

  const failure = translationFailure(value, original, ceiling);

  return failure ? invalidReply(phase, failure) : value;
}

export function validateTranslationReply(value: unknown, original: TranslationText): TranslationText {
  if (!exact(value, ['title', 'description'])) {
    return invalidReply('content', 'invalid_shape');
  }

  return {
    title: translatedField(value.title, original.title, TRANSLATION.replyTitleBytes, 'translation_title'),
    description: translatedField(
      value.description,
      original.description,
      TRANSLATION.replyDescriptionBytes,
      'translation_description',
    ),
  };
}
