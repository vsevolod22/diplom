// @vitest-environment node
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createReleaseEvidence } from '@/features/scans/comparison/model/createReleaseEvidence';
import {
  parseReleaseEvidence,
  serializeReleaseEvidence,
  type ReleaseEvidence,
} from '@/features/scans/comparison/model/releaseEvidenceFormat';
import {
  compareInventories,
  compareVulnerabilities,
  evaluateReleaseDecision,
  type ScanSnapshot,
} from '@/features/scans/comparison/analysis';
import { loadScanComparison } from '@/features/scans/comparison/reports';
import { fixtureScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { compareDemoIds as ids } from '@/shared/api/scans/scanComparisonFixture';

const digest = (char: string) => `sha256:${char.repeat(64)}`;
const passingEvidence: ReleaseEvidence = {
  schemaVersion: 1,
  scope: 'demo',
  policyVersion: 'oci-release-v1',
  outcome: 'PASS',
  snapshots: {
    A: { digest: digest('a'), platform: 'linux/amd64', dbManifestDigest: digest('d') },
    B: { digest: digest('b'), platform: 'linux/amd64', dbManifestDigest: digest('d') },
  },
  rules: {
    cve: { ruleId: 'new-high-critical', outcome: 'PASS', facts: { addedHighCritical: 0 } },
    user: {
      ruleId: 'user-root-regression',
      outcome: 'PASS',
      facts: { before: 'DEFAULT_ROOT', after: 'NONZERO_UID' },
    },
    coverage: {
      ruleId: 'required-coverage',
      outcome: 'PASS',
      facts: { cveComparable: true, sbomComparable: true, userComparable: true },
    },
  },
};

function reverseKeys(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .reverse()
      .map(([key, child]) => [key, reverseKeys(child)]),
  );
}

const invalidChanges: Record<string, (raw: ReleaseEvidence) => void> = {
  'unknown top-level key': (raw) => Object.assign(raw, { owner: 'private' }),
  'unknown snapshot side': (raw) => Object.assign(raw.snapshots, { C: raw.snapshots.A }),
  'unknown snapshot key': (raw) => Object.assign(raw.snapshots.A, { scanId: 'private' }),
  'unknown rule slot': (raw) => Object.assign(raw.rules, { secret: {} }),
  'unknown rule key': (raw) => Object.assign(raw.rules.cve, { reason: 'private' }),
  'unknown CVE fact': (raw) => Object.assign(raw.rules.cve.facts!, { cveId: 'private' }),
  'unknown USER fact': (raw) => Object.assign(raw.rules.user.facts!, { uid: 42 }),
  'unknown coverage fact': (raw) => Object.assign(raw.rules.coverage.facts, { secretComparable: true }),
  'wrong schema version': (raw) => Object.assign(raw, { schemaVersion: 2 }),
  'unknown scope': (raw) => Object.assign(raw, { scope: 'live' }),
  'unknown outcome': (raw) => Object.assign(raw, { outcome: 'UNKNOWN' }),
  'wrong policy version': (raw) => Object.assign(raw, { policyVersion: 'oci-release-v2' }),
  'wrong rule ID': (raw) => Object.assign(raw.rules.cve, { ruleId: 'other' }),
  'non-sha256 digest': (raw) => (raw.snapshots.A.digest = 'sha512:' + 'a'.repeat(64)),
  'noncanonical DB digest': (raw) => (raw.snapshots.B.dbManifestDigest = digest('D')),
  'equal snapshots': (raw) => (raw.snapshots.B.digest = raw.snapshots.A.digest),
  'wrong platform': (raw) => Object.assign(raw.snapshots.B, { platform: 'linux/arm64' }),
  'missing required nullable key': (raw) => Reflect.deleteProperty(raw.snapshots.B, 'dbManifestDigest'),
  'wrong aggregate': (raw) => (raw.outcome = 'INDETERMINATE'),
  'coverage PASS despite missing SBOM': (raw) => (raw.rules.coverage.facts.sbomComparable = false),
  'coverage FAIL': (raw) => {
    raw.rules.coverage.outcome = raw.outcome = 'FAIL';
  },
  'different known DBs despite CVE comparability': (raw) => (raw.snapshots.B.dbManifestDigest = digest('e')),
  'missing DB digest in A despite CVE comparability': (raw) => (raw.snapshots.A.dbManifestDigest = null),
  'missing DB digest in B despite CVE comparability': (raw) => (raw.snapshots.B.dbManifestDigest = null),
  'both DB digests missing despite CVE comparability': (raw) => {
    raw.snapshots.A.dbManifestDigest = raw.snapshots.B.dbManifestDigest = null;
  },
  'CVE PASS without facts': (raw) => (raw.rules.cve.facts = null),
  'CVE PASS with confirmed addition': (raw) => (raw.rules.cve.facts = { addedHighCritical: 1 }),
  'CVE FAIL with no confirmed additions': (raw) => {
    raw.rules.cve.outcome = raw.outcome = 'FAIL';
  },
  'non-comparable CVE with a count': (raw) => {
    raw.rules.coverage.facts.cveComparable = false;
    raw.rules.cve.outcome = raw.rules.coverage.outcome = raw.outcome = 'INDETERMINATE';
  },
  'USER PASS despite root regression': (raw) =>
    (raw.rules.user.facts = { before: 'NONZERO_UID', after: 'NUMERIC_ROOT' }),
  'USER FAIL for root-to-root': (raw) => {
    raw.rules.user.facts = { before: 'DEFAULT_ROOT', after: 'NUMERIC_ROOT' };
    raw.rules.user.outcome = raw.outcome = 'FAIL';
  },
  'USER INDETERMINATE despite comparable classifications': (raw) => {
    raw.rules.user.outcome = raw.outcome = 'INDETERMINATE';
  },
  'comparable USER without facts': (raw) => (raw.rules.user.facts = null),
  'non-comparable USER with classifications': (raw) => {
    raw.rules.coverage.facts.userComparable = false;
    raw.rules.user.outcome = raw.rules.coverage.outcome = raw.outcome = 'INDETERMINATE';
  },
  'unknown USER classification': (raw) => Object.assign(raw.rules.user.facts!, { after: 'root' }),
};

describe('release evidence format', () => {
  it('serializes every level in schema order, compactly and with one trailing LF', () => {
    const expected = `${JSON.stringify(passingEvidence)}\n`;
    const raw = reverseKeys(passingEvidence);
    expect(JSON.stringify(raw)).not.toBe(expected.trimEnd());
    expect(serializeReleaseEvidence(raw)).toBe(expected);
    expect(parseReleaseEvidence(JSON.parse(expected))).toStrictEqual(passingEvidence);
  });

  it.each(Object.entries(invalidChanges))('rejects %s', (_description, change) => {
    const raw = structuredClone(passingEvidence);
    change(raw);
    expect(() => parseReleaseEvidence(raw)).toThrow();
  });

  it.each([-1, 0.5, 1001, Number.NaN, Number.POSITIVE_INFINITY, '1'])('rejects CVE count %s', (count) => {
    const raw = structuredClone(passingEvidence);
    raw.rules.cve.outcome = raw.outcome = 'FAIL';
    Object.assign(raw.rules.cve.facts!, { addedHighCritical: count });
    expect(() => serializeReleaseEvidence(raw)).toThrow();
  });

  it('accepts 1000 confirmed additions and keeps FAIL above a coverage gap', () => {
    const raw = structuredClone(passingEvidence);
    raw.rules.cve.facts = { addedHighCritical: 1000 };
    raw.rules.cve.outcome = raw.outcome = 'FAIL';
    raw.rules.coverage.facts.sbomComparable = false;
    raw.rules.coverage.outcome = 'INDETERMINATE';
    expect(parseReleaseEvidence(raw)).toEqual(raw);
    expect(() => parseReleaseEvidence({ ...raw, outcome: 'INDETERMINATE' })).toThrow();
  });

  it('accepts null facts for unavailable evidence without assigning a determinate result', () => {
    const raw = structuredClone(passingEvidence);
    raw.snapshots.A.dbManifestDigest = null;
    raw.snapshots.B.dbManifestDigest = null;
    raw.rules.cve.facts = raw.rules.user.facts = null;
    raw.rules.coverage.facts = { cveComparable: false, sbomComparable: false, userComparable: false };
    raw.rules.cve.outcome =
      raw.rules.user.outcome =
      raw.rules.coverage.outcome =
      raw.outcome =
        'INDETERMINATE';
    expect(parseReleaseEvidence(raw)).toEqual(raw);
  });

  it('allows INDETERMINATE with comparable CVE reports and no confirmed additions', () => {
    const raw = structuredClone(passingEvidence);
    raw.rules.cve.outcome = raw.outcome = 'INDETERMINATE';
    expect(parseReleaseEvidence(raw)).toEqual(raw);
    expect(() => parseReleaseEvidence({ ...raw, outcome: 'PASS' })).toThrow();
  });
});

const savedA = '10000000-0000-4000-8000-000000000001';
const savedB = '10000000-0000-4000-8000-000000000002';

function decisionFor(snapshots: readonly [ScanSnapshot, ScanSnapshot]) {
  const decision = evaluateReleaseDecision(
    snapshots,
    compareVulnerabilities(...snapshots),
    compareInventories(...snapshots),
    false,
  );

  if (!decision) {
    throw new Error('Expected a release decision');
  }

  return decision;
}

async function loadPair(a: string = ids.a, b: string = ids.b) {
  const snapshots = await loadScanComparison(fixtureScanTransport, a, b, new AbortController().signal);

  return {
    decision: decisionFor(snapshots),
    snapshots,
    reports: { A: `/demo/scans/${a}`, B: `/demo/scans/${b}` },
  };
}

function withScanId(snapshot: ScanSnapshot, scanId: string): ScanSnapshot {
  return { ...snapshot, status: { ...snapshot.status, scanId } };
}

describe('createReleaseEvidence', () => {
  it('exports only allowlisted facts and omits display reasons, finding rows and decision targets', async () => {
    const input = await loadPair();
    const {
      decision,
      snapshots: [a, b],
    } = input;
    const privateText = 'private owner repo URL chat token';
    decision.cve.reason = decision.user.reason = decision.coverage.reason = privateText;
    decision.cve.example = b.vuln?.rows[0];
    Object.assign(decision.cve.facts!, { url: privateText });
    Object.assign(decision.user.facts!, { chat: privateText });
    Object.assign(decision.coverage.facts, { owner: privateText });

    const expected: ReleaseEvidence = {
      ...passingEvidence,
      snapshots: {
        A: { ...passingEvidence.snapshots.A, digest: a.status.digest! },
        B: { ...passingEvidence.snapshots.B, digest: b.status.digest! },
      },
    };
    expect(createReleaseEvidence(input)).toBe(serializeReleaseEvidence(expected));
  });

  it('keeps canonical bytes and their SHA-256 stable without rewriting an earlier export', async () => {
    const input = await loadPair();
    const bytes = createReleaseEvidence(input);

    if (bytes === null) {
      throw new Error('Expected evidence for a complete pair');
    }

    const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
    const expectedHash = '4c8e5d30ae35de8c6a5c18a8bdbf37300254205c6db0219a22a19e061016f29f';
    expect(sha256(bytes)).toBe(expectedHash);
    expect(createReleaseEvidence(await loadPair())).toBe(bytes);

    const added = input.snapshots[1].vuln?.rows.find((row) => row.cveId === 'CVE-2099-1003');

    if (!added) {
      throw new Error('Expected an added CVE fixture');
    }

    added.severity = 'HIGH';
    expect(createReleaseEvidence(input)).toBeNull();
    const revised = createReleaseEvidence({ ...input, decision: decisionFor(input.snapshots) });

    if (revised === null) {
      throw new Error('Expected evidence with the current CVE decision');
    }

    expect(parseReleaseEvidence(JSON.parse(revised))).toMatchObject({
      outcome: 'FAIL',
      rules: { cve: { outcome: 'FAIL', facts: { addedHighCritical: 1 } } },
    });
    expect(sha256(revised)).not.toBe(expectedHash);
    expect(sha256(bytes)).toBe(expectedHash);
  });

  it('exports saved evidence for two UUID snapshots and a decision calculated for those IDs', async () => {
    const {
      snapshots: [a, b],
      decision: demoDecision,
    } = await loadPair();
    const snapshots = [withScanId(a, savedA), withScanId(b, savedB)] as const;
    const reports = { A: `/scans/${savedA}`, B: `/scans/${savedB}` };
    expect(createReleaseEvidence({ snapshots, reports, decision: demoDecision })).toBeNull();
    expect(createReleaseEvidence({ snapshots, reports, decision: decisionFor(snapshots) })).toBe(
      serializeReleaseEvidence({
        ...passingEvidence,
        scope: 'saved',
        snapshots: {
          A: { ...passingEvidence.snapshots.A, digest: a.status.digest! },
          B: { ...passingEvidence.snapshots.B, digest: b.status.digest! },
        },
      }),
    );
  });

  it.each([
    ['/scans', ids.a, ids.b],
    ['/scans', savedA, ids.b],
    ['/scans', savedA, '10000000-0000-0000-8000-000000000002'],
    ['/scans', savedA, '10000000-0000-4000-7000-000000000002'],
    ['/demo/scans', savedA, savedB],
    ['/demo/scans', ids.a, 'unknown-demo-id'],
  ])('rejects ID pair %s/%s and %s even with matching report paths', async (prefix, idA, idB) => {
    const {
      snapshots: [a, b],
    } = await loadPair();
    const snapshots = [withScanId(a, idA), withScanId(b, idB)] as const;
    const reports = { A: `${prefix}/${idA}`, B: `${prefix}/${idB}` };
    expect(createReleaseEvidence({ snapshots, reports, decision: decisionFor(snapshots) })).toBeNull();
  });

  it('preserves gaps as null, never substituting status-only DB metadata', async () => {
    const input = await loadPair(ids.a, ids.reassessment);
    const [, b] = input.snapshots;
    expect(b.status.perCheck?.vuln?.db).toBeDefined();
    const before = createReleaseEvidence(input);
    expect(before).toContain(`"dbManifestDigest":"${digest('1')}"`);

    b.vuln = undefined;
    const text = createReleaseEvidence(input);

    if (text === null) {
      throw new Error('Expected evidence with a coverage gap');
    }

    expect(parseReleaseEvidence(JSON.parse(text))).toMatchObject({
      outcome: 'INDETERMINATE',
      snapshots: { A: { dbManifestDigest: digest('d') }, B: { dbManifestDigest: null } },
      rules: { cve: { outcome: 'INDETERMINATE', facts: null } },
    });
  });

  it.each(['sbom', 'vuln', 'config', 'partial CVE rows', 'partial SBOM rows'] as const)(
    'rejects a stale PASS after losing %s evidence, even when the targets have not changed',
    async (lost) => {
      const input = await loadPair();
      const [, b] = input.snapshots;
      expect(input.decision.outcome).toBe('PASS');
      expect(createReleaseEvidence(input)).not.toBeNull();

      if (lost === 'config') {
        b.status.config = undefined;
      } else if (lost === 'sbom') {
        b.sbom = undefined;
      } else if (lost === 'partial CVE rows') {
        b.vuln?.rows.pop();
      } else if (lost === 'partial SBOM rows') {
        b.sbom?.rows.pop();
      } else {
        if (!b.vuln) {
          throw new Error('Expected CVE evidence');
        }

        b.vuln.metadata.node = { outcome: 'unsupported', reason: 'NODE_INVENTORY_UNKNOWN' };
      }

      const decision = decisionFor(input.snapshots);
      expect(decision.targets).toEqual(input.decision.targets);
      expect(createReleaseEvidence(input)).toBeNull();
      const current = createReleaseEvidence({ ...input, decision });

      if (current === null) {
        throw new Error('Expected current evidence with a coverage gap');
      }

      expect(parseReleaseEvidence(JSON.parse(current)).outcome).toBe('INDETERMINATE');
    },
  );

  it('rejects unbound, mixed-scope, or non-relative report paths', async () => {
    const input = await loadPair();
    const { A, B } = input.reports;
    for (const reports of [
      { A: B, B: A },
      { A, B: `/scans/${ids.b}` },
      { A: `https://example.test${A}`, B },
      { A, B: `${B}?key=secret` },
      { A, B: `${B}#finding` },
      { A: `/demo/scans/%63${ids.a.slice(1)}`, B },
    ]) {
      expect(createReleaseEvidence({ ...input, reports })).toBeNull();
    }
  });

  it('rejects wrong or reversed targets even when snapshot and report paths still match', async () => {
    const input = await loadPair();
    const { targets } = input.decision;
    for (const A of [
      { ...targets.A, scanId: ids.partial },
      { ...targets.A, digest: targets.B.digest },
      { ...targets.A, platform: 'linux/arm64' },
    ]) {
      expect(
        createReleaseEvidence({ ...input, decision: { ...input.decision, targets: { ...targets, A } } }),
      ).toBeNull();
    }
    expect(
      createReleaseEvidence({
        ...input,
        decision: { ...input.decision, targets: { A: targets.B, B: targets.A } },
      }),
    ).toBeNull();
  });

  it('requires both target revisions to match, including optional updatedAt', async () => {
    const input = await loadPair();
    const [a, b] = input.snapshots;
    a.status.updatedAt = '2026-11-01T10:00:00.000Z';
    b.status.updatedAt = '2026-11-01T10:01:00.000Z';
    const current = { ...input, decision: decisionFor(input.snapshots) };
    expect(createReleaseEvidence(current)).toBe(serializeReleaseEvidence(passingEvidence));

    const { targets } = current.decision;
    expect(
      createReleaseEvidence({
        ...current,
        decision: { ...current.decision, targets: { ...targets, A: { ...targets.A, updatedAt: undefined } } },
      }),
    ).toBeNull();
    b.status.updatedAt = '2026-11-01T10:02:00.000Z';
    expect(createReleaseEvidence(current)).toBeNull();
  });

  it('returns null when the decision or a pinned target cannot be confirmed', async () => {
    const input = await loadPair();
    expect(createReleaseEvidence({ ...input, decision: null })).toBeNull();
    expect(createReleaseEvidence({ ...input, decision: { ...input.decision, outcome: 'FAIL' } })).toBeNull();
    const [a] = input.snapshots;
    a.status.imageReference = undefined;
    expect(createReleaseEvidence(input)).toBeNull();
  });
});
