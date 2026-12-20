import type { CombinedOutcome } from '../../ledger/ledger.js';
import { buildResult } from '../../image-config/result.js';
import { digest, image, vuln } from './fixtures.js';

function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) {
      freeze(child);
    }
    Object.freeze(value);
  }

  return value;
}

// Separate, immutable legacy fixture. No archive receipt, public/execution profile,
// policy override or live scanner evidence. Shared by collection and durable compatibility regressions.
export function completedLegacyFourCheckFixture() {
  const outcomes: CombinedOutcome[] = [
    {
      check: 'secret',
      outcome: 'checked',
      scannerVersion: '0.69.3',
      findings: [
        {
          findingId: 'secret-0-1',
          ruleId: 'rule-0123456789abcdef',
          line: 1,
          evidenceRef: 'result-0-secret-1',
        },
        {
          findingId: 'secret-0-2',
          ruleId: 'rule-0123456789abcdef',
          line: 2,
          evidenceRef: 'result-0-secret-2',
        },
      ],
    },
    {
      check: 'sbom',
      outcome: 'checked',
      scannerVersion: '0.69.3',
      sbom: {
        image,
        platform: 'linux/amd64',
        os: { name: 'alpine', version: '3.20' },
        components: [
          { ecosystem: 'apk', name: 'busybox', version: '1.2-r0' },
          { ecosystem: 'npm', name: 'fixture-library', version: '1.0' },
        ],
      },
    },
    {
      check: 'vuln',
      outcome: 'checked',
      image,
      scannerVersion: '0.69.3',
      findings: [vuln(0), vuln(1), vuln(2, 'CRITICAL')],
    },
  ];
  const config = buildResult(
    { outcome: 'checked' },
    { dockerfile: false, iac: false },
    {
      manifestDigest: digest,
      configDigest: `sha256:${'d'.repeat(64)}`,
      platform: { os: 'linux', architecture: 'amd64' },
    },
    'DEFAULT_ROOT',
  );

  return freeze({
    target: {
      registry: 'registry-1.docker.io',
      repository: 'library/alpine',
      digest: digest as `sha256:${string}`,
      platform: 'linux/amd64',
      scope: 'image',
      checks: '["secret","sbom","vuln","config"]',
    },
    outcomes,
    config,
  });
}
