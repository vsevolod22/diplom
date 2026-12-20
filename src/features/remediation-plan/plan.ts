import { imageConfigurationAdvice, reviewSecret } from '@/features/scans/report/model/findingAdvice';
import { reportedFix } from '@/features/scans/report/model/groupVulnerabilityFindings';
import type { ScanStatus, VulnFinding } from '@/shared/api/scans/scanTransport';
import type { SecretEvidence } from './readEvidence';

type Severity = VulnFinding['severity'];
type VersionEvidence = { version: string | null; conflict: boolean };
type Advisory = VersionEvidence & { id: string; severity: Severity; findingIds: string[] };
type PackageAction = {
  kind: 'package';
  ecosystem: VulnFinding['ecosystem'];
  packageName: string;
  installedVersion: string;
  severity: Severity;
  advisories: Advisory[];
  targets: string[];
};
type ConfigAction = {
  kind: 'config';
  finding: NonNullable<ScanStatus['config']>['findings'][number];
  advice: ReturnType<typeof imageConfigurationAdvice>;
};
export type PlanAction =
  | PackageAction
  | ConfigAction
  | { kind: 'secret'; count: number; rules: Map<string | null, SecretEvidence[]>; action: string }
  | { kind: 'os-eol' };

export const severityLabels: Record<Severity, string> = {
  CRITICAL: 'Критическая',
  HIGH: 'Высокая',
  MEDIUM: 'Средняя',
  LOW: 'Низкая',
  UNKNOWN: 'Не определена',
};
const severityOrder: Record<Severity, number> = { CRITICAL: 1, HIGH: 2, MEDIUM: 3, LOW: 4, UNKNOWN: 5 };
const exactVersion = /^[A-Za-z0-9][A-Za-z0-9._+~:-]{0,79}$/;
const packageManagers = { apk: 'Alpine', deb: 'Debian / Ubuntu', rpm: 'RPM' } as const;

function versionForRows(rows: VulnFinding[]): VersionEvidence {
  const reported = new Set(rows.map(reportedFix).filter((version) => version !== null));
  const candidates = new Set([
    ...reported,
    ...rows.flatMap(
      ({ advisory }) => advisory?.assessments.flatMap(({ fixedVersion }) => fixedVersion ?? []) ?? [],
    ),
  ]);

  if (candidates.size > 1 || rows.some(({ advisory }) => advisory?.conflicts.includes('fixedVersion'))) {
    return { version: null, conflict: true };
  }

  const [version] = reported;

  return {
    version:
      version && exactVersion.test(version) && rows.every((row) => row.installedVersion !== version)
        ? version
        : null,
    conflict: false,
  };
}

function packageActions(findings: VulnFinding[]): PackageAction[] {
  const packages = new Map<
    string,
    Pick<PackageAction, 'ecosystem' | 'packageName' | 'installedVersion'> & {
      byAdvisory: Map<string, VulnFinding[]>;
    }
  >();
  for (const finding of findings) {
    const { ecosystem, packageName, installedVersion, cveId } = finding;
    const key = JSON.stringify([ecosystem, packageName, installedVersion]);
    const group = packages.get(key) ?? { ecosystem, packageName, installedVersion, byAdvisory: new Map() };
    const rows = group.byAdvisory.get(cveId) ?? [];
    rows.push(finding);
    group.byAdvisory.set(cveId, rows);
    packages.set(key, group);
  }

  return Array.from(packages.values(), ({ byAdvisory, ...identity }) => {
    const advisories = Array.from(
      byAdvisory,
      ([id, rows]): Advisory => ({
        id,
        severity: rows.reduce<Severity>(
          (highest, row) => (severityOrder[row.severity] < severityOrder[highest] ? row.severity : highest),
          'UNKNOWN',
        ),
        findingIds: rows.map(({ findingId }) => findingId).sort(),
        ...versionForRows(rows),
      }),
    ).sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity] || a.id.localeCompare(b.id));

    return {
      kind: 'package',
      ...identity,
      severity: advisories[0].severity,
      advisories,
      targets: [...new Set(advisories.flatMap(({ version }) => version ?? []))],
    };
  });
}

function order(action: PlanAction) {
  if (action.kind === 'secret') {
    return 0;
  }

  if (action.kind === 'package') {
    return severityOrder[action.severity];
  }

  if (action.kind === 'os-eol') {
    return 2;
  }

  return 3;
}

export function buildRemediationPlan(status: ScanStatus, findings: VulnFinding[], secrets: SecretEvidence[]) {
  const actions: PlanAction[] = packageActions(findings);
  const vuln = status.perCheck?.vuln;

  if (vuln?.reason === 'OS_EOL' || (vuln?.os?.outcome === 'unsupported' && vuln.os.reason === 'OS_EOL')) {
    actions.push({ kind: 'os-eol' });
  }

  if (status.config?.config.outcome === 'checked') {
    for (const finding of status.config.findings) {
      if (finding.manifestDigest === status.digest && status.platform === 'linux/amd64') {
        actions.push({ kind: 'config', finding, advice: imageConfigurationAdvice(finding) });
      }
    }
  }

  if (secrets.length) {
    const rules = new Map<string | null, SecretEvidence[]>();
    for (const secret of secrets) {
      const group = rules.get(secret.rule) ?? [];
      group.push(secret);
      rules.set(secret.rule, group);
    }
    actions.push({
      kind: 'secret',
      count: secrets.length,
      rules,
      action: `${reviewSecret} Пересоберите образ так, чтобы секрет не попадал ни в один его слой.`,
    });
  }

  return actions.sort((a, b) => order(a) - order(b));
}

export function packageLocation(action: PackageAction) {
  const { ecosystem, packageName } = action;

  if (ecosystem === 'apk' || ecosystem === 'deb' || ecosystem === 'rpm') {
    return `Проверьте пакет в базовом образе и в этапе сборки, где он установлен (${packageManagers[ecosystem]}). Если пакет приходит из базы, обновите базовый образ; иначе — зависимость этого этапа.`;
  }

  if (ecosystem === 'npm') {
    return 'Найдите зависимость в манифесте и lock-файле. Для транзитивной зависимости обновите родительский пакет или разрешение зависимости и пересоздайте lock-файл.';
  }

  if (ecosystem === 'gomod' && (packageName === 'stdlib' || packageName === 'toolchain')) {
    return 'Обновляйте Go в сборочном этапе и заново соберите программу, которая попадает в образ.';
  }

  return 'Найдите зависимость в манифесте или составе сборочного этапа и пересоберите приложение, которое попадает в образ.';
}
