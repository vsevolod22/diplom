import { ScanNotFoundError } from './httpScanTransport';
import { PUBLIC_IMAGE_PROFILE } from './publicImageProfile';
import { countVulnerabilityIdentifiers } from './publicVulnerabilityIdentifiers';
import { normalizeReportQuery, type SbomReportQuery, type VulnReportQuery } from './reportView';
import { parseScanDependencies } from './scanDependencies';
import {
  parseCurrentSbom,
  parseCurrentStatus,
  parseCurrentVuln,
  type ScanSummary,
  type VulnFinding,
} from './scanTransport';
import { scanChecks } from './types';

export const compareDemoIds = {
  a: 'compare-demo-a',
  b: 'compare-demo-b',
  reassessment: 'compare-demo-reassessment',
  partial: 'compare-demo-partial',
} as const;
export const compareDemoRevision = 'compare-fixture-v2';
type DemoId = (typeof compareDemoIds)[keyof typeof compareDemoIds];
export const isCompareDemoId = (id: string): id is DemoId =>
  Object.values(compareDemoIds).some((value) => value === id);
const profile = PUBLIC_IMAGE_PROFILE;
const platform = 'linux/amd64';
const scannerVersion = '0.69.3';
const checksVersion = 'trivy-0.69.3-public-archive-v2';
const coverage = 'image';
const repository = 'registry-1.docker.io/example/compare-demo';
const digest = (char: string) => `sha256:${char.repeat(64)}`;
const db = {
  envelopeVersion: 1,
  signer: 'local-db-operator-v1',
  schemaVersion: 2,
  source: `ghcr.io/aquasecurity/trivy-db@${digest('d')}`,
  manifestDigest: digest('d'),
  artifactSha256: 'e'.repeat(64),
  metadataSha256: 'f'.repeat(64),
  dbSha256: '0'.repeat(64),
  updatedAt: '2026-11-01T08:00:00.000000000Z',
  downloadedAt: '2026-11-01T08:05:00.000000000Z',
  nextUpdate: '2026-11-02T08:00:00.000000000Z',
};
const secondDb = {
  ...db,
  source: `ghcr.io/aquasecurity/trivy-db@${digest('1')}`,
  manifestDigest: digest('1'),
  artifactSha256: '2'.repeat(64),
  metadataSha256: '3'.repeat(64),
  dbSha256: '4'.repeat(64),
  updatedAt: '2026-11-01T10:10:00.000000000Z',
  downloadedAt: '2026-11-01T10:12:00.000000000Z',
  nextUpdate: '2026-11-02T10:10:00.000000000Z',
};
const vulnRow = (
  build: string,
  cveId: string,
  packageName: string,
  installedVersion: string,
  severity: VulnFinding['severity'],
  fixedVersion: string | null = null,
): VulnFinding => ({
  findingId: `${build}-${cveId}`,
  cveId,
  packageName,
  ecosystem: 'npm',
  installedVersion,
  severity,
  fixedVersion,
});
const findingsA = [
  vulnRow('a', 'CVE-2099-1001', 'example-web', '1.0.0', 'HIGH', '2.0.0'),
  vulnRow('a', 'CVE-2099-1002', 'example-web', '1.0.0', 'MEDIUM'),
];
const findingsB = [
  vulnRow('b', 'CVE-2099-1002', 'example-web', '2.0.0', 'MEDIUM'),
  vulnRow('b', 'CVE-2099-1003', 'example-parser', '1.0.0', 'LOW'),
];

function userReport(imageDigest: string, root: boolean) {
  const ruleId = 'IMGCFG_USER_ROOT';
  const config = {
    checksVersion: 'image-config-user-v1',
    resourcePolicyVersion: 'image-config-policy-v1',
    supportedRuleIds: [ruleId],
    completedRuleIds: [ruleId],
    config: { outcome: 'checked' },
    rules: [{ ruleId, outcome: 'checked' }],
    history: { outcome: 'unsupported', reason: 'RULE_NOT_IMPLEMENTED' },
    dockerfile: { outcome: 'unsupported', reason: 'SOURCE_NOT_PROVIDED' },
    iac: { outcome: 'unsupported', reason: 'SOURCE_NOT_PROVIDED' },
    findings: root
      ? [
          {
            findingId: digest('7'),
            ruleId,
            category: 'image-config',
            severity: 'MEDIUM',
            severitySource: 'image-config-user-v1',
            classification: 'DEFAULT_ROOT',
            message: 'Image metadata uses the default root user.',
            recommendation:
              'Set an explicit non-zero numeric image user; verify runtime identity separately.',
            location: '/config/User',
            manifestDigest: imageDigest,
            configDigest: digest('8'),
            platform: { os: 'linux', architecture: 'amd64' },
          },
        ]
      : [],
  };
  const { checksVersion, resourcePolicyVersion, supportedRuleIds, completedRuleIds, findings } = config;

  return {
    config,
    coverage: {
      check: 'config',
      coverage: 'image',
      outcome: 'checked',
      checksVersion,
      resourcePolicyVersion,
      supportedRuleIds,
      completedRuleIds,
      findingCount: findings.length,
    },
  };
}

export function comparisonFixture(id: DemoId) {
  const before = id === compareDemoIds.a;
  const partial = id === compareDemoIds.partial;
  const reassessment = id === compareDemoIds.reassessment;
  const imageDigest = digest(before ? 'a' : 'b');
  const image = `${repository}@${imageDigest}`;
  const checkedAt = `2026-11-01T${before ? '09:00' : partial ? '10:30' : reassessment ? '10:20' : '10:00'}:00.000Z`;
  const time = Date.parse(checkedAt);
  const findings = before
    ? findingsA
    : reassessment
      ? [...findingsB, vulnRow('repeat', 'CVE-2099-1004', 'example-web', '2.0.0', 'HIGH')]
      : findingsB;
  const user = userReport(imageDigest, before);
  const identifierCounts = countVulnerabilityIdentifiers(findings);
  const cveMetadata = {
    os: { outcome: 'checked' },
    node: { outcome: 'checked' },
    db: reassessment ? secondDb : db,
    resultContractVersion: 2,
    dbPolicy: {
      version: 2,
      policy: 'cve-db-updated-at-14d-v2',
      evaluatedAt: time,
      status: 'usable',
      warnings: [],
    },
    usableUntil: reassessment ? '2026-11-15T10:10:00.000000000Z' : '2026-11-15T08:00:00.000000000Z',
    workerCheckedAt: time,
  };
  const components = [
    { ecosystem: 'deb', name: 'base-files', version: '12.0' },
    { ecosystem: 'npm', name: before ? 'example-compat' : 'example-parser', version: '1.0.0' },
    { ecosystem: 'npm', name: 'example-web', version: before ? '1.0.0' : '2.0.0' },
  ];
  const method = { coverage, scannerVersion, checksVersion, checkedAt, errorCode: null };
  const sbomStatus = { check: 'sbom', ...method, outcome: 'checked', componentCount: components.length };
  const vulnStatus = partial
    ? { check: 'vuln', ...method, outcome: 'failed', reason: 'DB_UNAVAILABLE', errorCode: 'SCAN_FAILED' }
    : { check: 'vuln', ...method, ...cveMetadata, outcome: 'checked', findingCount: findings.length };
  const status = {
    scanId: id,
    imageReference: image,
    digest: imageDigest,
    platform,
    profile,
    state: partial ? 'partial' : 'completed',
    checks: scanChecks.filter((check) => check !== 'secret'),
    config: user.config,
    perCheck: { vuln: vulnStatus, sbom: sbomStatus, config: user.coverage },
    result: null,
    ...(!partial ? { identifierCounts } : {}),
  };
  const sbom = {
    outcome: 'checked',
    profile,
    coverage,
    image,
    platform,
    os: { name: 'debian', version: '12' },
    checkedAt,
    scannerVersion,
    components,
    componentCount: components.length,
    nextCursor: null,
  };
  const vuln = partial
    ? {
        outcome: 'failed',
        coverage,
        errorCode: 'SCAN_FAILED',
        reason: 'DB_UNAVAILABLE',
        findings: [],
        nextCursor: null,
      }
    : {
        outcome: 'checked',
        profile,
        coverage,
        image,
        platform,
        checkedAt,
        scannerVersion,
        ...cveMetadata,
        identifierCounts,
        findingCount: findings.length,
        findings,
        nextCursor: null,
      };

  return {
    status,
    sbom,
    vuln,
    targetLabel: `${repository}:demo (${before ? 'A' : partial ? 'неполная B' : reassessment ? 'переоценка B' : 'B'})`,
  };
}

function requireFixture(id: string) {
  if (!isCompareDemoId(id)) {
    throw new ScanNotFoundError();
  }

  return comparisonFixture(id);
}

export function compareDemoStatus(id: string) {
  return parseCurrentStatus(requireFixture(id).status);
}

export function compareDemoScans(): ScanSummary[] {
  return Object.values(compareDemoIds)
    .reverse()
    .map((id) => {
      const { status, targetLabel } = comparisonFixture(id);

      return { ...parseCurrentStatus(status), targetLabel };
    });
}

export function compareDemoVuln(id: string, cursor?: string, query?: VulnReportQuery) {
  if (cursor !== undefined) {
    throw new Error('Недопустимая страница демо');
  }

  const { vuln } = requireFixture(id);

  if (!query) {
    return parseCurrentVuln(vuln);
  }

  const count = 'findingCount' in vuln ? (vuln.findingCount ?? null) : null;

  return parseCurrentVuln(
    {
      ...vuln,
      page: {
        version: 1,
        ...normalizeReportQuery('vuln', query),
        offset: 0,
        returnedCount: vuln.findings.length,
        totalCount: count,
        matchedCount: count,
      },
    },
    query,
  );
}

export function compareDemoDependencies(id: string) {
  const { sbom } = requireFixture(id);
  // A contains example-compat -> example-web; B contains example-web -> example-parser.
  const edges = [
    [-2, 0],
    [-1, -2],
    [-1, id === compareDemoIds.a ? 1 : 2],
    id === compareDemoIds.a ? [1, 2] : [2, 1],
  ];
  const { image, platform, os, components } = sbom;

  return parseScanDependencies(
    {
      outcome: 'available',
      scanId: id,
      image,
      platform,
      os,
      components,
      dependencyGraph: { version: 1, edges },
    },
    id,
  );
}

export function compareDemoSbom(id: string, cursor?: string, query?: SbomReportQuery) {
  if (cursor !== undefined) {
    throw new Error('Недопустимая страница демо');
  }

  const { sbom } = requireFixture(id);

  if (!query) {
    return parseCurrentSbom(sbom);
  }

  return parseCurrentSbom(
    {
      ...sbom,
      page: {
        version: 1,
        ...normalizeReportQuery('sbom', query),
        offset: 0,
        returnedCount: sbom.componentCount,
        totalCount: sbom.componentCount,
        matchedCount: sbom.componentCount,
      },
    },
    query,
  );
}
