// Advisory-v1 is data only: no scanner URLs, computed scores, or inferred language.
export const advisoryAuthorities = Object.freeze([
  'alpine',
  'nvd',
  'ghsa',
  'npm',
  'nodejs-security-wg',
  'osv',
  'cve',
  'redhat',
  'ubuntu',
  'photon',
  'amazon',
  'oracle-oval',
  'julia',
  'alma',
  'azure',
  'rocky',
  'cbl-mariner',
  'bitnami',
  'ruby-advisory-db',
  'bottlerocket',
] as const);
export const ADVISORY_SOURCES = ['unknown', ...advisoryAuthorities] as const;
export type SourceId = (typeof ADVISORY_SOURCES)[number];
export const severities = ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type Severity = (typeof severities)[number];
export const states = [
  'available',
  'missing',
  'invalid',
  'redacted',
  'truncated',
  'unsupported',
  'omitted',
] as const;
export type FieldState = (typeof states)[number];
export type PlainField = { value: string | null; state: FieldState; redacted: boolean };
export type SourceCvss = {
  family: 'v2' | 'v3';
  version: '2.0' | '3.0' | '3.1' | null;
  versionState: FieldState;
  reportedScore: number | null;
  scoreState: FieldState;
  vector: string | null;
  vectorState: FieldState;
};
export type AdvisoryAssessment = {
  source: SourceId;
  provenanceRef: string;
  title: PlainField;
  description: PlainField;
  language: string | null;
  severity: Severity | null;
  fixedVersion: string | null;
  cvss: SourceCvss | null;
};
export type AdvisoryReference = {
  kind: 'canonical' | 'calculator';
  authority: 'cve' | 'nvd' | 'first';
  url: string;
};
export const conflicts = ['title', 'description', 'severity', 'fixedVersion', 'cvss'] as const;
export const limitations = [
  'invalid_metadata',
  'redaction',
  'field_limit',
  'assessment_limit',
  'reference_limit',
  'finding_budget',
  'scan_budget',
  'report_budget',
] as const;
export type AdvisoryV1 = {
  schemaVersion: 1;
  state: 'available' | 'omitted';
  assessments: AdvisoryAssessment[];
  references: AdvisoryReference[];
  conflicts: (typeof conflicts)[number][];
  conflictState: 'none' | 'present' | 'unknown';
  limitations: (typeof limitations)[number][];
};
export type FindingWithAdvisory = { findingId: string; cveId: string; advisory?: AdvisoryV1 | null };
export const ADVISORY_FINDING_BYTES = 16_384;
export const ADVISORY_SCAN_BYTES = 1_048_576;
export const MAX_ASSESSMENTS = 16;
export const TITLE_BYTES = 512;
export const DESCRIPTION_BYTES = 4096;
export const cvssFamilies = ['v2', 'v3'] as const;

export function isMember<T extends string>(choices: readonly T[], value: unknown): value is T {
  const allowed: readonly string[] = choices;

  return typeof value === 'string' && allowed.includes(value);
}

export const arrayOverhead = (length: number) => 2 + Math.max(0, length - 1);
export const jsonBytes = (value: unknown): number => Buffer.byteLength(JSON.stringify(value));
export const plainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) &&
  Reflect.ownKeys(value).every(
    (key) =>
      typeof key === 'string' &&
      !['__proto__', 'prototype', 'constructor'].includes(key) &&
      'value' in Object.getOwnPropertyDescriptor(value, key)!,
  );
export const missing = (): PlainField => ({ value: null, state: 'missing', redacted: false });
export const advisoryVersion = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._+~:-]{0,79}$/.test(value);
export const language = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 35 && /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/.test(value);

function utf8Prefix(value: string, max: number): string {
  let result = '',
    bytes = 0;
  for (const character of value) {
    bytes += Buffer.byteLength(character);

    if (bytes > max) {
      break;
    }

    result += character;
  }

  return result;
}

function sanitizePlain(value: string): string {
  return (
    value
      .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/gi, '')
      .replace(/<(script|style|iframe|object|svg)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '')
      .replace(/<[^<>]*>/g, '')
      // eslint-disable-next-line no-useless-escape -- Preserve the audited markup-stripping regex verbatim.
      .replace(/!?\[([^\[\]]*)\]\([^)]*\)/g, '$1')
      .replace(/(?:https?:\/\/|www\.)[^\s<>]+/gi, '')
      .replace(
        /\b(?:(?:basic|bearer)\s+(?:"(?:\\.|[^"\\])*(?:"|$)|'(?:\\.|[^'\\])*(?:'|$)|[^\r\n,;}]+)|(?:password|passwd|secret|credentials?|api[_-]?key|access[_-]?key|token|signature|x-amz-[\w-]+)["']?\s*[:=]\s*(?:"(?:\\.|[^"\\])*(?:"|$)|'(?:\\.|[^'\\])*(?:'|$)|[^\r\n,;}]+))/gi,
        '',
      )
      .replace(
        /\b(?:CANARY[\w-]*|[\w-]*CANARY[\w-]*|AKIA[A-Z0-9]{16}|gh[pousr]_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]{12,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b/gi,
        '',
      )
      // eslint-disable-next-line no-control-regex -- Intentionally strip control characters from advisory display text.
      .replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ufeff\ud800-\udfff]/gu, ' ')
      .trim()
  );
}

export function normalizePlain(value: unknown, max: number): PlainField {
  if (value == null || value === '') {
    return missing();
  }

  if (typeof value !== 'string') {
    return { value: null, state: 'invalid', redacted: false };
  }

  let safe = value,
    redacted = false,
    truncated = false;
  // Removing nested markup/controls can expose another link or credential. Bound
  // closure work; unsafe optional text must not invalidate a core CVE or siblings.
  for (let pass = 0; pass < 8; pass++) {
    const cleaned = sanitizePlain(safe);
    redacted ||= cleaned !== safe.trim();

    if (!cleaned) {
      return { value: null, state: redacted ? 'redacted' : 'missing', redacted };
    }

    truncated ||= Buffer.byteLength(cleaned) > max;
    const next = utf8Prefix(cleaned, max).trimEnd();

    if (next === safe) {
      return { value: next, state: truncated ? 'truncated' : 'available', redacted };
    }

    safe = next;
  }

  // Validate the final bounded/truncated representation as well, without weakening
  // the stored validator or retaining text that would change on its next pass.
  if (sanitizePlain(safe) !== safe) {
    return { value: null, state: 'invalid', redacted };
  }

  return { value: safe, state: truncated ? 'truncated' : 'available', redacted };
}

// Only base metrics are implemented. Optional or unknown metrics fail closed.
export function validV3Vector(value: unknown): value is string {
  if (typeof value !== 'string' || Buffer.byteLength(value) > 256 || !/^CVSS:3\.[01]\//.test(value)) {
    return false;
  }

  const metrics: Record<string, string> = {
    AV: 'NALP',
    AC: 'LH',
    PR: 'NLH',
    UI: 'NR',
    S: 'UC',
    C: 'NLH',
    I: 'NLH',
    A: 'NLH',
  };
  const parts = value.split('/').slice(1),
    seen = new Set<string>();

  return (
    parts.length === 8 &&
    parts.every((part) => {
      const [key, level, extra] = part.split(':');

      if (
        !Object.hasOwn(metrics, key) ||
        !level ||
        level.length !== 1 ||
        extra !== undefined ||
        !metrics[key].includes(level) ||
        seen.has(key)
      ) {
        return false;
      }

      seen.add(key);

      return true;
    })
  );
}

export function validScore(score: unknown): score is number {
  return typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 10;
}

export function references(cveId: string, assessments: AdvisoryAssessment[]): AdvisoryReference[] {
  const refs: AdvisoryReference[] = /^CVE-[0-9]{4}-[0-9]{4,12}$/.test(cveId)
    ? [
        { kind: 'canonical', authority: 'cve', url: `https://www.cve.org/CVERecord?id=${cveId}` },
        { kind: 'canonical', authority: 'nvd', url: `https://nvd.nist.gov/vuln/detail/${cveId}` },
      ]
    : [];

  if (refs.length > 0 && assessments.some((a) => a.cvss?.version === '3.1' && validV3Vector(a.cvss.vector))) {
    refs.push({ kind: 'calculator', authority: 'first', url: 'https://www.first.org/cvss/calculator/3.1' });
  }

  return refs;
}

export function stableKey(value: unknown): string {
  return JSON.stringify(value, (_key, item) =>
    plainObject(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((key) => [key, item[key]]),
        )
      : item,
  );
}
