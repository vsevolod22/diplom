import { z } from 'zod';

const digest = z.string().regex(/^sha256:[a-f0-9]{64}$/);
const outcome = z.enum(['PASS', 'FAIL', 'INDETERMINATE']);
const userClassification = z.enum(['DEFAULT_ROOT', 'NUMERIC_ROOT', 'NONZERO_UID']);
const snapshot = z.strictObject({
  digest,
  platform: z.literal('linux/amd64'),
  dbManifestDigest: digest.nullable(),
});

// Schema order is also the wire order: Zod builds fresh objects in this order at every level.
const releaseEvidence = z
  .strictObject({
    schemaVersion: z.literal(1),
    scope: z.enum(['demo', 'saved']),
    policyVersion: z.literal('oci-release-v1'),
    outcome,
    snapshots: z.strictObject({ A: snapshot, B: snapshot }),
    rules: z.strictObject({
      cve: z.strictObject({
        ruleId: z.literal('new-high-critical'),
        outcome,
        facts: z.strictObject({ addedHighCritical: z.number().int().min(0).max(1000) }).nullable(),
      }),
      user: z.strictObject({
        ruleId: z.literal('user-root-regression'),
        outcome,
        facts: z.strictObject({ before: userClassification, after: userClassification }).nullable(),
      }),
      coverage: z.strictObject({
        ruleId: z.literal('required-coverage'),
        outcome,
        facts: z.strictObject({
          cveComparable: z.boolean(),
          sbomComparable: z.boolean(),
          userComparable: z.boolean(),
        }),
      }),
    }),
  })
  .superRefine(({ snapshots: { A, B }, rules: { cve, user, coverage }, outcome }, ctx) => {
    const invalid = (path: string[], message: string) => ctx.addIssue({ code: 'custom', path, message });

    if (A.digest === B.digest) {
      invalid(['snapshots', 'B', 'digest'], 'Expected distinct image digests');
    }

    const { cveComparable, sbomComparable, userComparable } = coverage.facts;
    const expectedCoverage = cveComparable && sbomComparable && userComparable ? 'PASS' : 'INDETERMINATE';

    if (coverage.outcome !== expectedCoverage) {
      invalid(['rules', 'coverage', 'outcome'], 'Coverage outcome contradicts comparability');
    }

    if (
      cveComparable &&
      (A.dbManifestDigest === null ||
        B.dbManifestDigest === null ||
        A.dbManifestDigest !== B.dbManifestDigest)
    ) {
      invalid(
        ['rules', 'coverage', 'facts', 'cveComparable'],
        'Comparable CVE reports require the same non-null DB digest',
      );
    }

    if (!cveComparable) {
      if (cve.facts !== null || cve.outcome !== 'INDETERMINATE') {
        invalid(
          ['rules', 'cve'],
          'Non-comparable CVE reports cannot establish facts or a determinate outcome',
        );
      }
    } else if (!cve.facts || cve.facts.addedHighCritical > 0 !== (cve.outcome === 'FAIL')) {
      // Zero confirmed additions does not rule out an ambiguous or unknown-severity addition.
      invalid(['rules', 'cve'], 'CVE outcome contradicts the confirmed addition count');
    }

    if (!userComparable) {
      if (user.facts !== null || user.outcome !== 'INDETERMINATE') {
        invalid(
          ['rules', 'user'],
          'Non-comparable USER reports cannot establish facts or a determinate outcome',
        );
      }
    } else {
      const expectedUser =
        user.facts?.before === 'NONZERO_UID' && user.facts.after !== 'NONZERO_UID' ? 'FAIL' : 'PASS';

      if (!user.facts || user.outcome !== expectedUser) {
        invalid(['rules', 'user'], 'USER outcome contradicts the recorded classifications');
      }
    }

    const outcomes = [cve.outcome, user.outcome, coverage.outcome];
    const expectedOutcome = outcomes.includes('FAIL')
      ? 'FAIL'
      : outcomes.includes('INDETERMINATE')
        ? 'INDETERMINATE'
        : 'PASS';

    if (outcome !== expectedOutcome) {
      invalid(['outcome'], 'Aggregate outcome contradicts rule outcomes');
    }
  });

export type ReleaseEvidence = z.infer<typeof releaseEvidence>;

export function parseReleaseEvidence(raw: unknown): ReleaseEvidence {
  return releaseEvidence.parse(raw);
}

export function serializeReleaseEvidence(raw: unknown): string {
  return `${JSON.stringify(parseReleaseEvidence(raw))}\n`;
}
