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
  normalizePlain,
  plainObject,
  references,
  severities,
  stableKey,
  states,
  validScore,
  validV3Vector,
  type AdvisoryAssessment,
  type AdvisoryReference,
  type AdvisoryV1,
  type FindingWithAdvisory,
} from './advisory-fields.js';

// Reject malformed stored data without trying to repair or reallocate it.
const MAX_REFERENCES = 8;
const unavailableVectorStates = ['missing', 'invalid', 'unsupported', 'omitted'] as const;
const exact = (value: unknown, keys: string[]): value is Record<string, unknown> =>
  plainObject(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));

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
    (row.fixedVersion !== null && !advisoryVersion(row.fixedVersion))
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
