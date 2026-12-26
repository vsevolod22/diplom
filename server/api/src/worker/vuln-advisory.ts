import {
  ADVISORY_FINDING_BYTES,
  ADVISORY_SCAN_BYTES,
  ADVISORY_SOURCES,
  DESCRIPTION_BYTES,
  MAX_ASSESSMENTS,
  TITLE_BYTES,
  advisoryVersion,
  arrayOverhead,
  conflicts,
  cvssFamilies,
  isMember,
  jsonBytes,
  language,
  limitations,
  missing,
  normalizePlain,
  plainObject,
  references,
  severities,
  stableKey,
  validScore,
  validV3Vector,
  type AdvisoryAssessment,
  type AdvisoryV1,
  type FindingWithAdvisory,
  type SourceCvss,
  type SourceId,
} from './advisory-fields.js';

export {
  ADVISORY_FINDING_BYTES,
  ADVISORY_SCAN_BYTES,
  ADVISORY_SOURCES,
  jsonBytes,
  normalizePlain,
  plainObject,
  validV3Vector,
  type AdvisoryAssessment,
  type AdvisoryReference,
  type AdvisoryV1,
  type FieldState,
  type PlainField,
  type Severity,
  type SourceCvss,
  type SourceId,
} from './advisory-fields.js';
export { validateAdvisory, validateAdvisoryBudget } from './advisory-validation.js';

export const sourceId = (value: unknown): SourceId => (isMember(ADVISORY_SOURCES, value) ? value : 'unknown');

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
  main.fixedVersion = advisoryVersion(raw.FixedVersion) ? raw.FixedVersion : null;
  const rating = addAssessment(rows, sourceId(raw.SeveritySource));
  rating.severity = isMember(severities, raw.Severity) ? raw.Severity : null;

  rows.invalidMetadata ||=
    (raw.Language != null && !language(raw.Language)) ||
    (raw.FixedVersion != null && raw.FixedVersion !== '' && !advisoryVersion(raw.FixedVersion)) ||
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
