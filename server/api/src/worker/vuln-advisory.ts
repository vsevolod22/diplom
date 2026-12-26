// Advisory-v1 is data only: no scanner URLs, computed scores, or inferred language.
export const ADVISORY_SOURCES = [
  'unknown',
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
] as const;
export type SourceId = (typeof ADVISORY_SOURCES)[number];
export type Severity = 'UNKNOWN' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
const severities: Severity[] = ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const states = [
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
const conflicts = ['title', 'description', 'severity', 'fixedVersion', 'cvss'] as const;
const limitations = [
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
export const ADVISORY_FINDING_BYTES = 16_384;
export const ADVISORY_SCAN_BYTES = 1_048_576;
const MAX_ASSESSMENTS = 16;
const MAX_REFERENCES = 8;
const TITLE_BYTES = 512;
const DESCRIPTION_BYTES = 4096;
const cvssFamilies = ['v2', 'v3'] as const;
const unavailableVectorStates = ['missing', 'invalid', 'unsupported', 'omitted'] as const;

function isMember<T extends string>(choices: readonly T[], value: unknown): value is T {
  const allowed: readonly string[] = choices;

  return typeof value === 'string' && allowed.includes(value);
}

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
const exact = (value: unknown, keys: string[]): value is Record<string, unknown> =>
  plainObject(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));
export const sourceId = (value: unknown): SourceId => (isMember(ADVISORY_SOURCES, value) ? value : 'unknown');
const missing = (): PlainField => ({ value: null, state: 'missing', redacted: false });
const version = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._+~:-]{0,79}$/.test(value);
const language = (value: unknown): value is string =>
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

function validScore(score: unknown): score is number {
  return typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 10;
}

function cvss(raw: Record<string, unknown>, family: SourceCvss['family']): SourceCvss {
  const score = raw[family === 'v3' ? 'V3Score' : 'V2Score'];
  const rawVector = raw[family === 'v3' ? 'V3Vector' : 'V2Vector'];
  const reportedScore = validScore(score) ? score : null;
  const vector = family === 'v3' && validV3Vector(rawVector) ? rawVector : null;
  const vectorState = vector !== null ? 'available' : rawVector == null ? 'missing' : 'invalid';
  const v3Version = vector === null ? null : vector.startsWith('CVSS:3.0/') ? '3.0' : '3.1';

  return {
    family,
    version: family === 'v2' ? '2.0' : v3Version,
    versionState: family === 'v2' ? 'available' : vectorState,
    reportedScore,
    scoreState: reportedScore !== null ? 'available' : score == null ? 'missing' : 'invalid',
    vector,
    vectorState: family === 'v2' ? 'unsupported' : vectorState,
  };
}

function references(cveId: string, assessments: AdvisoryAssessment[]): AdvisoryReference[] {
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

function stableKey(value: unknown): string {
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

const compareKeys = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function uniqueAssessments(assessments: AdvisoryAssessment[]): AdvisoryAssessment[] {
  // Keep the last copy of each row. Sort on the same canonical keys used for grouping.
  const byKey = new Map(assessments.map((row) => [stableKey(row), row]));

  return [...byKey].sort(([a], [b]) => compareKeys(a, b)).map(([, row]) => row);
}

function hasConflict(
  assessments: AdvisoryAssessment[],
  read: (row: AdvisoryAssessment) => string | number | null,
): boolean {
  const values = new Set<string>();
  for (const row of assessments) {
    const value = read(row);

    if (value !== null) {
      values.add(stableKey(value));
    }
  }

  return values.size > 1;
}

function hasCvssConflict(assessments: AdvisoryAssessment[]): boolean {
  // Compare each reported field independently within its CVSS family.
  for (const family of cvssFamilies) {
    for (const field of ['reportedScore', 'vector', 'version'] as const) {
      if (hasConflict(assessments, (a) => (a.cvss?.family === family ? (a.cvss[field] ?? null) : null))) {
        return true;
      }
    }
  }

  return false;
}

function assessmentConflicts(
  assessments: AdvisoryAssessment[],
  prior: AdvisoryV1['conflicts'],
): AdvisoryV1['conflicts'] {
  return conflicts.filter((key) => {
    if (prior.includes(key)) {
      return true;
    }

    if (key === 'cvss') {
      return hasCvssConflict(assessments);
    }

    return hasConflict(assessments, (a) =>
      key === 'title' || key === 'description' ? a[key].value : a[key],
    );
  });
}

function assessmentLimits(assessments: AdvisoryAssessment[], prior: AdvisoryV1['limitations']) {
  const limits = new Set(prior);
  for (const a of assessments) {
    if (a.title.redacted || a.description.redacted) {
      limits.add('redaction');
    }

    if (a.title.state === 'truncated' || a.description.state === 'truncated') {
      limits.add('field_limit');
    }

    if (
      a.title.state === 'invalid' ||
      a.description.state === 'invalid' ||
      (a.cvss && [a.cvss.scoreState, a.cvss.vectorState].includes('invalid'))
    ) {
      limits.add('invalid_metadata');
    }
  }

  return limits;
}

type AdvisoryGroup = Pick<AdvisoryV1, 'assessments' | 'limitations'> &
  Partial<Pick<AdvisoryV1, 'conflicts' | 'conflictState'>>;

function finalize(cveId: string, group: AdvisoryGroup, stage: 'collect' | 'allocate'): AdvisoryV1 {
  // Conflicts and limitations cover every source, even if allocation discards rows.
  const { assessments, limitations: prior, conflicts: priorConflicts = [], conflictState } = group;
  const unique = uniqueAssessments(assessments);
  const found = assessmentConflicts(unique, priorConflicts);
  const limits = assessmentLimits(unique, prior);
  const truncated = stage === 'allocate' && unique.length > MAX_ASSESSMENTS;

  if (truncated) {
    limits.add('assessment_limit');
  }

  const kept = truncated ? unique.slice(0, MAX_ASSESSMENTS) : unique;

  return {
    schemaVersion: 1,
    state: 'available',
    assessments: kept,
    references: references(cveId, kept),
    conflicts: found,
    conflictState: conflictState === 'unknown' || truncated ? 'unknown' : found.length ? 'present' : 'none',
    limitations: limitations.filter((l) => limits.has(l)),
  };
}

type SourceRows = {
  provenanceRef: string;
  assessments: AdvisoryAssessment[];
  invalidMetadata: boolean;
};

// Each observation has its own fields even when the source IDs agree.
function addAssessment(rows: SourceRows, source: SourceId): AdvisoryAssessment {
  const row: AdvisoryAssessment = {
    source,
    provenanceRef: rows.provenanceRef,
    title: missing(),
    description: missing(),
    language: null,
    severity: null,
    fixedVersion: null,
    cvss: null,
  };
  rows.assessments.push(row);

  return row;
}

function collectMainMetadata(raw: Record<string, unknown>, rows: SourceRows) {
  const main = addAssessment(rows, plainObject(raw.DataSource) ? sourceId(raw.DataSource.ID) : 'unknown');
  main.title = normalizePlain(raw.Title, TITLE_BYTES);
  main.description = normalizePlain(raw.Description, DESCRIPTION_BYTES);
  main.language = language(raw.Language) ? raw.Language : null;
  main.fixedVersion = version(raw.FixedVersion) ? raw.FixedVersion : null;
  const rating = addAssessment(rows, sourceId(raw.SeveritySource));
  rating.severity = isMember(severities, raw.Severity) ? raw.Severity : null;

  rows.invalidMetadata ||=
    (raw.Language != null && !language(raw.Language)) ||
    (raw.FixedVersion != null && raw.FixedVersion !== '' && !version(raw.FixedVersion)) ||
    (raw.DataSource != null && (!plainObject(raw.DataSource) || sourceId(raw.DataSource.ID) === 'unknown')) ||
    (raw.SeveritySource != null && sourceId(raw.SeveritySource) === 'unknown');
}

function metadataEntries(raw: Record<string, unknown>, key: 'VendorSeverity' | 'CVSS', rows: SourceRows) {
  if (raw[key] == null) {
    return [];
  }

  if (!plainObject(raw[key])) {
    rows.invalidMetadata = true;

    return [];
  }

  return Object.entries(raw[key]);
}

function collectVendorSeverities(raw: Record<string, unknown>, rows: SourceRows) {
  for (const [name, score] of metadataEntries(raw, 'VendorSeverity', rows)) {
    const source = sourceId(name);

    if (
      source === 'unknown' ||
      typeof score !== 'number' ||
      !Number.isInteger(score) ||
      score < 0 ||
      score > 4
    ) {
      rows.invalidMetadata = true;
      continue;
    }

    addAssessment(rows, source).severity = severities[score];
  }
}

function collectCvss(raw: Record<string, unknown>, rows: SourceRows) {
  for (const [name, data] of metadataEntries(raw, 'CVSS', rows)) {
    if (!plainObject(data)) {
      rows.invalidMetadata = true;
      continue;
    }

    // Unknown CVSS sources retain their observations under 'unknown'.
    const source = sourceId(name);

    if (source === 'unknown') {
      rows.invalidMetadata = true;
    }

    const keys = Object.keys(data);
    for (const family of cvssFamilies) {
      if (keys.some((key) => key.startsWith(family === 'v3' ? 'V3' : 'V2'))) {
        addAssessment(rows, source).cvss = cvss(data, family);
      }
    }

    if (keys.some((key) => !['V2Score', 'V2Vector', 'V3Score', 'V3Vector'].includes(key))) {
      rows.invalidMetadata = true;
    }
  }
}

export function normalizeAdvisory(
  raw: Record<string, unknown>,
  provenanceRef: string,
  cveId: string,
): AdvisoryV1 {
  const rows: SourceRows = { provenanceRef, assessments: [], invalidMetadata: false };
  collectMainMetadata(raw, rows);
  collectVendorSeverities(raw, rows);
  collectCvss(raw, rows);

  return finalize(
    cveId,
    { assessments: rows.assessments, limitations: rows.invalidMetadata ? ['invalid_metadata'] : [] },
    'collect',
  );
}

export function mergeAdvisories(a: AdvisoryV1, b: AdvisoryV1, cveId: string): AdvisoryV1 {
  return finalize(
    cveId,
    {
      assessments: [...a.assessments, ...b.assessments],
      limitations: [...a.limitations, ...b.limitations],
      conflicts: [...a.conflicts, ...b.conflicts],
      conflictState: a.conflictState === 'unknown' || b.conflictState === 'unknown' ? 'unknown' : undefined,
    },
    'collect',
  );
}

export function omittedAdvisory(reason: 'finding_budget' | 'scan_budget' | 'report_budget'): AdvisoryV1 {
  return {
    schemaVersion: 1,
    state: 'omitted',
    assessments: [],
    references: [],
    conflicts: [],
    conflictState: 'unknown',
    limitations: [reason],
  };
}

type FindingWithAdvisory = { findingId: string; cveId: string; advisory?: AdvisoryV1 | null };
const arrayOverhead = (length: number) => 2 + Math.max(0, length - 1);

export function allocateAdvisoryBudget<T extends FindingWithAdvisory>(findings: T[]): T[] {
  const copies = findings.map((f) => ({ ...f }));
  // Reserve every compact omission first, so the limit is never exceeded by later rows.
  const reserved = jsonBytes(omittedAdvisory('scan_budget'));
  let used = copies.reduce((n, f) => n + (f.advisory ? reserved : 0), arrayOverhead(copies.length));
  for (const f of [...copies].sort((a, b) => compareKeys(a.findingId, b.findingId))) {
    if (!f.advisory) {
      continue;
    }

    if (f.advisory.state === 'available') {
      f.advisory = finalize(f.cveId, f.advisory, 'allocate');
    }

    if (jsonBytes(f) > ADVISORY_FINDING_BYTES) {
      f.advisory = omittedAdvisory('finding_budget');
    }

    const delta = jsonBytes(f.advisory) - reserved;

    if (used + delta > ADVISORY_SCAN_BYTES) {
      f.advisory = omittedAdvisory('scan_budget');
    } else {
      used += delta;
    }
  }

  return copies;
}

function invalid(): never {
  throw new TypeError('Invalid vulnerability advisory');
}

function plainArray(value: unknown): value is unknown[] {
  return (
    Array.isArray(value) &&
    Object.getPrototypeOf(value) === Array.prototype &&
    Reflect.ownKeys(value).every(
      (key) =>
        typeof key === 'string' &&
        (key === 'length' || /^(0|[1-9][0-9]*)$/.test(key)) &&
        'value' in Object.getOwnPropertyDescriptor(value, key)!,
    ) &&
    Object.keys(value).length === value.length
  );
}

function orderedUnique(value: unknown, allowed: readonly string[]): value is string[] {
  const order: readonly unknown[] = allowed;

  return (
    plainArray(value) &&
    value.every(
      (item, i) => isMember(allowed, item) && (i === 0 || order.indexOf(value[i - 1]) < order.indexOf(item)),
    )
  );
}

function validatePlain(value: unknown, max: number): void {
  if (
    !exact(value, ['value', 'state', 'redacted']) ||
    !isMember(states, value.state) ||
    typeof value.redacted !== 'boolean'
  ) {
    invalid();
  }

  if (value.state === 'available' || value.state === 'truncated') {
    if (
      typeof value.value !== 'string' ||
      !value.value ||
      Buffer.byteLength(value.value) > max ||
      normalizePlain(value.value, max).value !== value.value
    ) {
      invalid();
    }
  } else if (value.value !== null) {
    invalid();
  }

  if (value.state === 'redacted' && !value.redacted) {
    invalid();
  }
}

function validateCvss(c: unknown): void {
  if (
    !exact(c, [
      'family',
      'version',
      'versionState',
      'reportedScore',
      'scoreState',
      'vector',
      'vectorState',
    ]) ||
    !isMember(cvssFamilies, c.family) ||
    !isMember(['available', 'missing', 'invalid'], c.scoreState) ||
    !isMember(states, c.vectorState) ||
    !isMember(states, c.versionState)
  ) {
    invalid();
  }

  if (c.scoreState === 'available' ? !validScore(c.reportedScore) : c.reportedScore !== null) {
    invalid();
  }

  if (c.family === 'v2') {
    if (
      c.version !== '2.0' ||
      c.versionState !== 'available' ||
      c.vector !== null ||
      c.vectorState !== 'unsupported'
    ) {
      invalid();
    }
  } else if (c.vectorState === 'available') {
    if (!validV3Vector(c.vector) || c.version !== c.vector.slice(5, 8) || c.versionState !== 'available') {
      invalid();
    }
  } else if (
    c.vector !== null ||
    c.version !== null ||
    !isMember(unavailableVectorStates, c.vectorState) ||
    !isMember(unavailableVectorStates, c.versionState)
  ) {
    invalid();
  }
}

function validateAssessment(row: unknown): asserts row is AdvisoryAssessment {
  if (
    !exact(row, [
      'source',
      'provenanceRef',
      'title',
      'description',
      'language',
      'severity',
      'fixedVersion',
      'cvss',
    ]) ||
    !isMember(ADVISORY_SOURCES, row.source) ||
    typeof row.provenanceRef !== 'string' ||
    !/^target-[a-f0-9]{64}$/.test(row.provenanceRef) ||
    (row.language !== null && !language(row.language)) ||
    (row.severity !== null && !isMember(severities, row.severity)) ||
    (row.fixedVersion !== null && !version(row.fixedVersion))
  ) {
    invalid();
  }

  validatePlain(row.title, TITLE_BYTES);
  validatePlain(row.description, DESCRIPTION_BYTES);

  if (row.cvss !== null) {
    validateCvss(row.cvss);
  }
}

function validateAssessments(rows: unknown[]): asserts rows is AdvisoryAssessment[] {
  const seen = new Set<string>();
  for (const row of rows) {
    validateAssessment(row);
    const key = stableKey(row);

    if (seen.has(key)) {
      invalid();
    }

    seen.add(key);
  }
}

function validateReferences(refs: unknown[], allowed: AdvisoryReference[]) {
  let previous = -1;
  for (const ref of refs) {
    if (!exact(ref, ['kind', 'authority', 'url'])) {
      invalid();
    }

    const index = allowed.findIndex(
      (r) => r.kind === ref.kind && r.authority === ref.authority && r.url === ref.url,
    );

    if (index <= previous) {
      invalid();
    }

    previous = index;
  }
}

export function validateAdvisory(value: unknown, cveId: string): asserts value is AdvisoryV1 {
  if (
    !exact(value, [
      'schemaVersion',
      'state',
      'assessments',
      'references',
      'conflicts',
      'conflictState',
      'limitations',
    ]) ||
    value.schemaVersion !== 1 ||
    !isMember(['available', 'omitted'], value.state) ||
    !plainArray(value.assessments) ||
    value.assessments.length > MAX_ASSESSMENTS ||
    !plainArray(value.references) ||
    value.references.length > MAX_REFERENCES ||
    !orderedUnique(value.conflicts, conflicts) ||
    !orderedUnique(value.limitations, limitations) ||
    !isMember(['none', 'present', 'unknown'], value.conflictState)
  ) {
    invalid();
  }

  if (
    (value.conflictState === 'present' && value.conflicts.length === 0) ||
    (value.conflictState === 'none' && value.conflicts.length !== 0)
  ) {
    invalid();
  }

  if (
    value.state === 'omitted' &&
    (value.assessments.length ||
      value.references.length ||
      value.conflicts.length ||
      value.conflictState !== 'unknown' ||
      !value.limitations.some((l) => ['finding_budget', 'scan_budget', 'report_budget'].includes(l)))
  ) {
    invalid();
  }

  validateAssessments(value.assessments);
  const allowed = references(cveId, value.assessments);
  validateReferences(value.references, allowed);

  if (jsonBytes(value) > ADVISORY_FINDING_BYTES) {
    invalid();
  }
}

export function validateAdvisoryBudget(findings: FindingWithAdvisory[]): void {
  if (!plainArray(findings)) {
    invalid();
  }

  let bytes = arrayOverhead(findings.length);
  for (const finding of findings) {
    if (!plainObject(finding)) {
      invalid();
    }

    if (finding.advisory == null) {
      continue;
    }

    validateAdvisory(finding.advisory, finding.cveId);

    if (jsonBytes(finding) > ADVISORY_FINDING_BYTES) {
      invalid();
    }

    bytes += jsonBytes(finding.advisory);
  }

  if (bytes > ADVISORY_SCAN_BYTES) {
    invalid();
  }
}
