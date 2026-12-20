import type { VulnFinding } from '@/shared/api/scans/scanTransport';

type Advisory = NonNullable<VulnFinding['advisory']>;
type Assessment = Advisory['assessments'][number];
type SavedCvss = Pick<NonNullable<Assessment['cvss']>, 'family' | 'version' | 'reportedScore' | 'vector'>;
type SourceValues = {
  severities: Set<VulnFinding['severity']>;
  cvss: Map<string, SavedCvss>;
};

export type SavedSeverityEvidence = {
  sources: VulnFinding['severitySources'];
  advisoryState: Advisory['state'] | 'unavailable';
  limited: boolean;
  bySource: Map<Assessment['source'], SourceValues>;
};

export function projectSeverityEvidence(finding: VulnFinding): SavedSeverityEvidence {
  const { advisory, severitySources } = finding;
  const bySource: SavedSeverityEvidence['bySource'] = new Map();

  if (advisory?.state === 'available') {
    for (const { source, severity, cvss } of advisory.assessments) {
      const reportedScore = cvss?.scoreState === 'available' ? cvss.reportedScore : null;
      const vector = cvss?.vectorState === 'available' ? cvss.vector : null;

      if (severity === null && reportedScore === null && vector === null) {
        continue;
      }

      const values: SourceValues = bySource.get(source) ?? { severities: new Set(), cvss: new Map() };

      if (severity !== null) {
        values.severities.add(severity);
      }

      if (cvss && (reportedScore !== null || vector !== null)) {
        const { family, version } = cvss;
        values.cvss.set(JSON.stringify([family, version, reportedScore, vector]), {
          family,
          version,
          reportedScore,
          vector,
        });
      }

      bySource.set(source, values);
    }
  }

  return {
    sources: severitySources,
    advisoryState: advisory?.state ?? 'unavailable',
    limited: advisory?.conflictState === 'unknown' || (advisory?.limitations.length ?? 0) > 0,
    bySource,
  };
}

function compareSources(
  a: SavedSeverityEvidence['sources'],
  b: SavedSeverityEvidence['sources'],
): 'same' | 'changed' | 'unknown' {
  if (!a?.length || !b?.length || a.includes('unknown') || b.includes('unknown')) {
    return 'unknown';
  }

  const right = new Set(b);

  return a.length === right.size && a.every((source) => right.has(source)) ? 'same' : 'changed';
}

function haveDifferentValues<T>(a: ReadonlySet<T>, b: ReadonlySet<T>) {
  // A value present only on one side may simply be missing from the other report.
  return [...a].some((value) => !b.has(value)) && [...b].some((value) => !a.has(value));
}

function knownSeverities({ severities }: SourceValues) {
  return new Set([...severities].filter((severity) => severity !== 'UNKNOWN'));
}

function cvssValues({ cvss }: SourceValues) {
  const byVersion = new Map<
    NonNullable<SavedCvss['version']>,
    { scores: Set<number>; vectors: Set<string> }
  >();
  for (const { version, reportedScore, vector } of cvss.values()) {
    if (version === null) {
      continue;
    }

    const values = byVersion.get(version) ?? { scores: new Set<number>(), vectors: new Set<string>() };

    if (reportedScore !== null) {
      values.scores.add(reportedScore);
    }

    if (vector !== null) {
      values.vectors.add(vector.split('/').sort().join('/'));
    }

    byVersion.set(version, values);
  }

  return byVersion;
}

function compareSourceValues(a?: SavedSeverityEvidence, b?: SavedSeverityEvidence) {
  if (!a || !b || a.limited || b.limited) {
    return false;
  }

  for (const [source, left] of a.bySource) {
    const right = b.bySource.get(source);

    if (source === 'unknown' || !right) {
      continue;
    }

    if (haveDifferentValues(knownSeverities(left), knownSeverities(right))) {
      return true;
    }

    const rightCvss = cvssValues(right);
    for (const [version, leftValues] of cvssValues(left)) {
      const rightValues = rightCvss.get(version);

      if (
        rightValues &&
        (haveDifferentValues(leftValues.scores, rightValues.scores) ||
          haveDifferentValues(leftValues.vectors, rightValues.vectors))
      ) {
        return true;
      }
    }
  }

  return false;
}

export function compareSeverityEvidence(a?: SavedSeverityEvidence, b?: SavedSeverityEvidence) {
  return { sources: compareSources(a?.sources, b?.sources), valuesDiffer: compareSourceValues(a, b) };
}
