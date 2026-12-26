import { downloadJsonFile } from '@/shared/utils/downloadJsonFile';
import type { GitHubSourceReport } from './githubScanTransport';
import { canonicalReferences } from './vulnAdvisory';

type Advisory = GitHubSourceReport['vulnerabilities']['findings'][number];
export type GitHubStaticCheck = 'secrets' | 'configuration';
type StaticRule = { label: string; description: string };
const staticRules: Record<GitHubStaticCheck, Record<string, StaticRule>> = {
  secrets: {
    'github-token-format': {
      label: 'Совпадение с форматом токена GitHub',
      description: 'Text matches a supported GitHub token format.',
    },
    'stripe-secret-key-format': {
      label: 'Совпадение с форматом секретного ключа Stripe',
      description: 'Text matches a Stripe live secret-key format.',
    },
    'private-key-format': {
      label: 'Признаки закрытого ключа',
      description: 'Text matches a supported private-key format.',
    },
  },
  configuration: {
    'dockerfile-root-user': {
      label: 'В Dockerfile задан пользователь root или UID 0',
      description: 'A Dockerfile USER instruction explicitly selects root or UID 0.',
    },
    'compose-privileged': {
      label: 'Для сервиса Compose включён привилегированный режим',
      description: 'A Compose service directly declares privileged: true.',
    },
  },
};

export function githubStaticRule(check: GitHubStaticCheck, ruleId: string) {
  const id = ruleId.toLowerCase();
  const rules = staticRules[check];

  if (Object.hasOwn(rules, id)) {
    return { id, ...rules[id] };
  }

  // The v1 schema accepts new rule IDs. Keep the finding without forwarding an unrecognized string.
  return {
    id: `${check}-unrecognized-rule`,
    label: 'Неизвестное правило',
    description: 'A static check reported a finding with an unrecognized rule.',
  };
}

export function githubStaticFileReference(path: string | null) {
  return path !== null && /^git-file-[a-f0-9]{64}$/.test(path) ? path : null;
}

export function githubAdvisoryReference(value: string) {
  const id = value.toUpperCase();

  if (/^GHSA-[A-Z0-9]{4}(?:-[A-Z0-9]{4}){2}$/.test(id)) {
    const canonicalId = `GHSA-${id.slice(5).toLowerCase()}`;

    return { id: canonicalId, url: `https://github.com/advisories/${canonicalId}` };
  }

  const nvd = canonicalReferences(id).find((reference) => reference.authority === 'nvd');

  return nvd ? { id, url: nvd.url } : null;
}

export function githubReportCoverage(report: GitHubSourceReport) {
  const { omittedFiles, dependencies, vulnerabilities, secrets, configuration } = report;

  return {
    inventoryPartial: omittedFiles > 0 || dependencies.outcome !== 'checked',
    findingsPartial:
      omittedFiles > 0 ||
      vulnerabilities.outcome !== 'checked' ||
      secrets.outcome !== 'checked' ||
      configuration.outcome !== 'checked',
  };
}

export function gitHubReportCommitIdentity(commitUrl: string) {
  const separator = '/commit/';
  const index = commitUrl.lastIndexOf(separator);

  return {
    repositoryUrl: commitUrl.slice(0, index),
    sha: commitUrl.slice(index + separator.length),
  };
}

function archiveCounts(report: GitHubSourceReport) {
  return {
    trackedFiles: report.trackedFiles,
    inspectedFiles: report.inspectedFiles,
    omittedFiles: report.omittedFiles,
  };
}

function npmIdentity(item: GitHubSourceReport['dependencies']['packages'][number]) {
  const parts = item.name.split('/');
  const [scope, localName] = parts;
  const name = localName ?? scope;
  const group = localName === undefined ? undefined : scope;
  const purlName = parts.map(encodeURIComponent).join('/');
  const purl = `pkg:npm/${purlName}@${encodeURIComponent(item.version)}`;

  return { name, group, purl };
}

function buildCycloneDxComponents(packages: GitHubSourceReport['dependencies']['packages']) {
  const inventory = new Map<
    string,
    { name: string; group?: string; version: string; lockfiles: Set<string> }
  >();
  for (const item of packages) {
    // Keep lockfile provenance when the same npm package appears more than once.
    const { name, group, purl } = npmIdentity(item);
    const existing = inventory.get(purl);

    if (existing) {
      existing.lockfiles.add(item.manifest);
    } else {
      inventory.set(purl, { name, group, version: item.version, lockfiles: new Set([item.manifest]) });
    }
  }

  return Array.from(inventory, ([purl, item]) => ({
    type: 'library',
    'bom-ref': purl,
    name: item.name,
    ...(item.group ? { group: item.group } : {}),
    version: item.version,
    purl,
    properties: Array.from(item.lockfiles, (lockfile) => ({
      name: 'diplom:github:lockfile',
      value: lockfile,
    })),
  }));
}

export function buildGitHubCycloneDx(report: GitHubSourceReport) {
  const { repositoryUrl, sha } = gitHubReportCommitIdentity(report.commitUrl);
  const { inventoryPartial } = githubReportCoverage(report);
  const { outcome, packages } = report.dependencies;
  const components = buildCycloneDxComponents(packages);
  const metadataProperties = {
    scope: 'npm ecosystem lockfiles',
    reportVersion: report.version,
    archiveSha256: report.archiveSha256,
    ...archiveCounts(report),
    dependencyOutcome: outcome,
    partialEvidence: inventoryPartial,
  };

  return {
    $schema: 'http://cyclonedx.org/schema/bom-1.6.schema.json',
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    version: 1,
    metadata: {
      timestamp: report.checkedAt,
      component: {
        type: 'application',
        'bom-ref': report.commitUrl,
        name: repositoryUrl.slice('https://github.com/'.length),
        version: sha,
        externalReferences: [{ type: 'vcs', url: report.commitUrl }],
      },
      properties: Object.entries(metadataProperties).map(([name, value]) => ({
        name: `diplom:github:${name}`,
        value: String(value),
      })),
    },
    components,
    ...(inventoryPartial
      ? {
          compositions: [
            {
              aggregate: outcome === 'unsupported' || outcome === 'failed' ? 'unknown' : 'incomplete',
              assemblies: [report.commitUrl],
            },
          ],
        }
      : {}),
  };
}

const sarifLevel = {
  CRITICAL: 'error',
  HIGH: 'error',
  MEDIUM: 'warning',
  LOW: 'note',
  UNKNOWN: 'note',
} as const satisfies Record<Advisory['severity'], string>;

function lockfileLocation(path: string) {
  // Lone surrogates are not encodable as a URI. A finding can still be exported without a location.
  if (/[\ud800-\udfff]/u.test(path)) {
    return {};
  }

  const uri = path.split('/').map(encodeURIComponent).join('/');

  return { locations: [{ physicalLocation: { artifactLocation: { uri } } }] };
}

function sarifFixMessage(fixedVersion: Advisory['fixedVersion'], fixedVersions: Advisory['fixedVersions']) {
  if (fixedVersions) {
    return `Fixed versions: ${fixedVersions.join(', ')}.`;
  }

  return fixedVersion === null ? 'No fixed version reported.' : `Fixed version: ${fixedVersion}.`;
}

type SarifRule = { id: string; shortDescription: { text: string }; helpUri?: string };

function sarifAdvisories(
  findings: GitHubSourceReport['vulnerabilities']['findings'],
  rules: Map<string, SarifRule>,
) {
  return findings.flatMap((item) => {
    const reference = githubAdvisoryReference(item.id);

    if (!reference) {
      return [];
    }

    rules.set(reference.id, {
      id: reference.id,
      shortDescription: { text: `Dependency advisory ${reference.id}` },
      helpUri: reference.url,
    });
    const { packageName, installedVersion, fixedVersion, fixedVersions, severity } = item;
    const fix = sarifFixMessage(fixedVersion, fixedVersions);

    return [
      {
        ruleId: reference.id,
        level: sarifLevel[severity],
        message: { text: `${packageName}@${installedVersion} is affected by ${reference.id}. ${fix}` },
        ...lockfileLocation(item.manifest),
        properties: {
          check: 'vulnerabilities',
          packageName,
          installedVersion,
          fixedVersion,
          ...(fixedVersions ? { fixedVersions } : {}),
          severity,
        },
      },
    ];
  });
}

function sarifStaticFindings(
  report: GitHubSourceReport,
  check: GitHubStaticCheck,
  rules: Map<string, SarifRule>,
) {
  return report[check].findings.map((item) => {
    const rule = githubStaticRule(check, item.ruleId);
    const message = { text: rule.description };
    rules.set(rule.id, { id: rule.id, shortDescription: message });
    const fileReference = check === 'configuration' ? githubStaticFileReference(item.path) : null;

    return {
      ruleId: rule.id,
      level: 'warning',
      message,
      properties: {
        check,
        locationRedacted: true,
        ...(fileReference === null ? {} : { fileReference, line: item.line }),
      },
    };
  });
}

export function buildGitHubSarif(report: GitHubSourceReport) {
  const { repositoryUrl, sha } = gitHubReportCommitIdentity(report.commitUrl);
  const { vulnerabilities, secrets, configuration } = report;
  const rules = new Map<string, SarifRule>();
  const advisories = sarifAdvisories(vulnerabilities.findings, rules);
  const staticFindings = (['secrets', 'configuration'] as const).flatMap((check) =>
    sarifStaticFindings(report, check, rules),
  );

  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: { driver: { name: 'Diplom GitHub source report', rules: Array.from(rules.values()) } },
        versionControlProvenance: [{ repositoryUri: repositoryUrl, revisionId: sha }],
        properties: {
          reportVersion: report.version,
          commitUrl: report.commitUrl,
          archiveSha256: report.archiveSha256,
          checkedAt: report.checkedAt,
          ...archiveCounts(report),
          partialEvidence: githubReportCoverage(report).findingsPartial,
          coverage: {
            vulnerabilities: { outcome: vulnerabilities.outcome, dbUpdatedAt: vulnerabilities.dbUpdatedAt },
            secrets: { outcome: secrets.outcome, inspectedFiles: secrets.inspectedFiles },
            configuration: { outcome: configuration.outcome, inspectedFiles: configuration.inspectedFiles },
          },
        },
        results: [...advisories, ...staticFindings],
      },
    ],
  };
}

export function downloadGitHubReport(report: GitHubSourceReport, format: 'cyclonedx' | 'sarif') {
  const { sha } = gitHubReportCommitIdentity(report.commitUrl);
  const isSbom = format === 'cyclonedx';
  const filename = isSbom ? `github-sbom-${sha}.cdx.json` : `github-findings-${sha}.sarif`;
  const document = isSbom ? buildGitHubCycloneDx(report) : buildGitHubSarif(report);
  downloadJsonFile(filename, JSON.stringify(document, null, 2));
}
