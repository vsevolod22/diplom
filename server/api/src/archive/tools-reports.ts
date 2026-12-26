import type { ArchiveCheck, ArchiveFinding, ArchivePackage, ToolOutput } from './contract.js';
import { ToolError, type Execution, type ToolId } from './tools-process.js';

type Severity = ArchiveFinding['severity'];
type Row = Record<string, unknown>;

function valid(condition: unknown): asserts condition {
  if (!condition) {
    throw new ToolError('Инструмент вернул некорректный отчёт.');
  }
}

function object(value: unknown): Row {
  valid(value && typeof value === 'object' && !Array.isArray(value));

  return value as Row;
}

function array(value: unknown): unknown[] {
  valid(Array.isArray(value));

  return value;
}

function optionalArray(value: unknown): unknown[] {
  return value === undefined ? [] : array(value);
}

function text(value: unknown): string {
  valid(typeof value === 'string' && value.trim().length);

  return value;
}

function count(value: unknown): number {
  valid(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);

  return value;
}

function exit(result: Execution, ...allowed: number[]) {
  if (!allowed.includes(result.code)) {
    throw new ToolError('Инструмент завершился с ошибкой.');
  }
}

function json(result: Execution, ...allowed: number[]): unknown {
  exit(result, ...allowed);
  try {
    const data: unknown = JSON.parse(result.stdout);

    if (!Array.isArray(data)) {
      const report = object(data);
      valid(!report.error && !report.Error && !report.errors && !report.Errors);
    }

    return data;
  } catch {
    throw new ToolError('Инструмент вернул некорректный отчёт.');
  }
}

const priorities: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
function severity(value: unknown): Severity {
  const level = text(value).toLowerCase();

  if (level === 'unknown' || level === 'negligible') {
    return 'info';
  }

  const match = priorities.find((item) => item === level);
  valid(match);

  return match;
}

// Keep the most severe findings even if they occur at the end of a large report.
class Findings {
  private readonly groups = new Map<Severity, ArchiveFinding[]>();
  total = 0;

  add(level: Severity, title: string, detail?: string) {
    this.total++;
    const group = this.groups.get(level) ?? [];

    if (group.length < 50) {
      group.push({ severity: level, title, ...(detail && { detail }) });
    }

    this.groups.set(level, group);
  }

  report(id: ToolId, summary: string, partial?: string): ArchiveCheck {
    const findings = priorities.flatMap((level) => this.groups.get(level) ?? []).slice(0, 50);

    return {
      id,
      state: partial ? 'partial' : this.total ? 'findings' : 'passed',
      summary: partial ?? summary,
      total: this.total,
      findings,
    };
  }
}

function vulnerability(
  found: Findings,
  identifier: unknown,
  level: unknown,
  name: unknown,
  version: unknown,
) {
  const id = text(identifier);
  const detail =
    typeof name === 'string' && typeof version === 'string' && safePackageFields(name, version)
      ? `${name} · ${version}`
      : undefined;
  found.add(
    severity(level),
    /^CVE-\d{4}-\d{4,9}$/.test(id) ? `Уязвимость ${id}` : 'Уязвимость пакета',
    detail,
  );
}

function trivyResult(raw: unknown) {
  const item = object(raw);
  valid(!item.Error && !item.Errors);
  const vulnerabilities = optionalArray(item.Vulnerabilities);
  const secrets = optionalArray(item.Secrets);
  const packages = optionalArray(item.Packages);
  valid(item.Class === 'os-pkgs' || item.Class === 'lang-pkgs' || item.Class === 'secret');
  valid(item.Class === 'secret' ? !packages.length && !vulnerabilities.length : !secrets.length);

  return { packages, vulnerabilities, secrets };
}

function trivyLimitation(result: Execution, hasDatabase: boolean, scannedPackages: boolean) {
  if (!hasDatabase) {
    return 'Проверены только секреты: локальная база уязвимостей недоступна.';
  }

  if (!scannedPackages) {
    return 'Секреты проверены. Нет данных о проверенных пакетах.';
  }

  if (/OS version is no longer supported|security updates are not provided/i.test(result.stderr)) {
    return 'Поддержка ОС завершена. В базе могут отсутствовать сведения о новых уязвимостях.';
  }

  if (/\b(?:WARN|ERROR|FATAL)\b/.test(result.stderr)) {
    return 'Trivy сообщил об ограничениях проверки.';
  }
}

export function trivyReport(result: Execution, hasDatabase: boolean): ArchiveCheck {
  const report = object(json(result, 0));
  valid(report.SchemaVersion === 2);
  valid(report.ArtifactType === undefined || report.ArtifactType === 'container_image');
  valid(report.Results !== undefined || report.ArtifactType === 'container_image');
  const found = new Findings();
  let scannedPackages = false;
  for (const raw of optionalArray(report.Results)) {
    const { packages, vulnerabilities, secrets } = trivyResult(raw);

    if (packages.length || vulnerabilities.length) {
      scannedPackages = true;
    }

    for (const pkg of packages) {
      text(object(pkg).Name);
    }
    for (const row of vulnerabilities) {
      const entry = object(row);
      vulnerability(found, entry.VulnerabilityID, entry.Severity, entry.PkgName, entry.InstalledVersion);
    }
    for (const row of secrets) {
      const entry = object(row);
      text(entry.RuleID);
      found.add(severity(entry.Severity), 'Возможный секрет в образе');
    }
  }
  const partial = trivyLimitation(result, hasDatabase, scannedPackages);

  return found.report('trivy', 'Проверены секреты и известные уязвимости пакетов.', partial);
}

function anchoreImageReport(result: Execution) {
  const report = object(json(result, 0));

  if (report.source !== undefined) {
    valid(object(report.source).type === 'image');
  }

  return report;
}

export function grypeReport(result: Execution): ArchiveCheck {
  const report = anchoreImageReport(result);

  if (report.descriptor !== undefined) {
    const descriptor = object(report.descriptor);
    valid(descriptor.name === 'grype');

    if (descriptor.db !== undefined) {
      const db = object(descriptor.db);
      const status = db.status === undefined ? db : object(db.status);
      valid(!status.error && (status.valid === undefined || status.valid === true));
    }
  }

  const found = new Findings();
  for (const row of array(report.matches)) {
    const match = object(row);
    const item = object(match.vulnerability);
    const pkg = match.artifact === undefined ? undefined : object(match.artifact);
    vulnerability(found, item.id, item.severity, pkg?.name, pkg?.version);
  }

  return found.report('grype', 'Сопоставление пакетов с локальной базой завершено.');
}

const packageTypes = new Set([
  'apk',
  'deb',
  'rpm',
  'npm',
  'python',
  'java-archive',
  'go-module',
  'gem',
  'rust-crate',
  'binary',
  'dotnet',
  'php-composer',
  'alpm',
  'cocoapods',
  'conan',
  'dart-pub',
  'hackage',
  'hex',
  'jenkins-plugin',
]);

function safePackageFields(name: string, version: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,79}$/.test(name)) {
    return false;
  }

  if (!/^v?\d[0-9A-Za-z.+:~_-]{0,47}$/.test(version) || name.includes('..') || version.includes('..')) {
    return false;
  }

  if (
    /(?:secret|token|password|passwd|api[-_]?key|private[-_]?key|^gh[pousr]_|^akia|^sk-|^eyj|[a-z0-9]{28})/i.test(
      name + ':' + version,
    )
  ) {
    return false;
  }

  return true;
}

function safePackage(value: unknown): ArchivePackage | undefined {
  const item = object(value);
  const name = text(item.name);
  const type = text(item.type);
  valid(typeof item.version === 'string');
  const version = item.version;

  if (!packageTypes.has(type) || !safePackageFields(name, version)) {
    return;
  }

  return { name, version, type };
}

function syftInventory(artifacts: unknown[]) {
  const packages: ArchivePackage[] = [];
  const seen = new Set<string>();
  let omitted = false;
  for (const raw of artifacts) {
    const pkg = safePackage(raw);

    if (!pkg) {
      omitted = true;
      continue;
    }

    const key = `${pkg.type}:${pkg.name}:${pkg.version}`;

    if (seen.has(key)) {
      continue;
    }

    if (packages.length >= 1000) {
      omitted = true;
      continue;
    }

    seen.add(key);
    packages.push(pkg);
  }

  return { packages, omitted };
}

export function syftReport(result: Execution): ToolOutput {
  const report = anchoreImageReport(result);
  const artifacts = array(report.artifacts);
  const { packages, omitted } = syftInventory(artifacts);
  const empty = !artifacts.length;
  const summary = omitted
    ? 'Часть записей скрыта или превышает лимит.'
    : 'Инвентаризация пакетов завершена.';

  return {
    checks: [
      {
        id: 'syft',
        state: empty || omitted ? 'partial' : 'passed',
        total: artifacts.length,
        summary: empty ? 'Syft не распознал пакеты в образе.' : summary,
        findings: [],
      },
    ],
    packages,
  };
}

export function hadolintReport(result: Execution): ArchiveCheck {
  const found = new Findings();
  const levels = new Map<string, Severity>([
    ['error', 'high'],
    ['warning', 'medium'],
    ['info', 'low'],
    ['style', 'info'],
  ]);
  for (const raw of array(json(result, 0, 1))) {
    const item = object(raw);
    const level = levels.get(text(item.level));
    const code = text(item.code);
    valid(level && /^(?:DL|SC)\d{4}$/.test(code));
    const line =
      typeof item.line === 'number' && Number.isSafeInteger(item.line) && item.line > 0
        ? `Строка ${item.line}`
        : undefined;
    found.add(level, `Замечание к Dockerfile: ${code}`, line);
  }
  valid(result.code === 0 || found.total > 0);

  return found.report('hadolint', 'Проверены инструкции Dockerfile.');
}

export function dockleReport(result: Execution): ArchiveCheck {
  const report = object(json(result, 0));
  const summary = object(report.summary);
  const found = new Findings();
  const levels = new Map<string, Severity>([
    ['FATAL', 'high'],
    ['WARN', 'medium'],
    ['INFO', 'info'],
  ]);
  const counts = new Map<string, number>();
  for (const raw of array(report.details)) {
    const item = object(raw);
    const level = text(item.level);
    const code = text(item.code);
    valid(/^(?:CIS|DKL)-(?:DI|LI)-\d{4}$/.test(code));
    counts.set(level, (counts.get(level) ?? 0) + 1);

    if (level === 'SKIP' || level === 'PASS') {
      continue;
    }

    const priority = levels.get(level);
    valid(priority);
    found.add(priority, `Нарушение рекомендации ${code}`);
  }
  for (const level of levels.keys()) {
    valid(count(summary[level.toLowerCase()]) === (counts.get(level) ?? 0));
  }
  const skipped = count(summary.skip);
  valid(skipped >= (counts.get('SKIP') ?? 0));
  valid(count(summary.pass) >= (counts.get('PASS') ?? 0));
  valid(count(summary.pass) + found.total + skipped > 0);

  return found.report(
    'dockle',
    'Проверены рекомендации по сборке образа.',
    skipped ? 'Часть правил пропущена.' : undefined,
  );
}

export function clamavReport(result: Execution): ArchiveCheck {
  exit(result, 0, 1);
  const found = new Findings();
  const files = /^Scanned files:\s*(\d+)\s*$/m.exec(result.stdout);
  const infected = /^Infected files:\s*(\d+)\s*$/m.exec(result.stdout);
  valid(files && infected && Number(files[1]) === 1 && Number(infected[1]) === result.code);
  valid(!/^Known viruses:\s*0\s*$/m.test(result.stdout));
  valid((result.code === 1) === / FOUND\r?$/m.test(result.stdout));
  let partial: string | undefined;

  if (/Heuristics\.Limits\.Exceeded|Heuristics\.Encrypted/i.test(result.stdout)) {
    partial = 'Не все вложения доступны для антивирусной проверки.';
  } else if (result.code === 1) {
    found.add('critical', 'Антивирус обнаружил подозрительное содержимое');
  }

  if (
    result.stderr.trim() ||
    /^(?:Total errors:\s*[1-9]|(?:LibClamAV )?(?:WARNING|ERROR):)/im.test(result.stdout)
  ) {
    partial = /virus database is older than 7 days/i.test(result.stdout + result.stderr)
      ? 'Антивирусная база старше семи дней. Проверка могла пропустить новые угрозы.'
      : 'Антивирус сообщил об ограничениях проверки.';
  }

  return found.report('clamav', 'Архив проверен по локальным антивирусным базам.', partial);
}

export function cosignReport(result: Execution): ArchiveCheck {
  if (result.code !== 0 || !/^Verified OK\r?$/m.test(`${result.stdout}\n${result.stderr}`)) {
    throw new ToolError('Не удалось подтвердить подпись архива ключом оператора.');
  }

  return new Findings().report('cosign', 'Подпись архива подтверждена ключом оператора.');
}

export function conftestReport(result: Execution): ArchiveCheck {
  const reports = array(json(result, 0, 1));
  valid(reports.length === 1);
  const report = object(reports[0]);
  valid(report.namespace === 'main' && optionalArray(report.exceptions).length === 0);
  const found = new Findings();
  const failures = optionalArray(report.failures);
  const warnings = optionalArray(report.warnings);
  valid(count(report.successes) + failures.length + warnings.length === 3);
  valid(warnings.length <= 1 && failures.length <= 2);
  valid(new Set(failures.map((entry) => object(entry).msg)).size === failures.length);
  valid((result.code === 1) === failures.length > 0);
  for (const raw of failures) {
    const code = object(raw).msg;
    valid(code === 'root' || code === 'private_key');
    found.add('high', code === 'root' ? 'Запуск с правами root' : 'Обнаружены признаки закрытого ключа');
  }
  for (const raw of warnings) {
    valid(object(raw).msg === 'no_healthcheck');
    found.add('low', 'Не задана проверка работоспособности');
  }

  return found.report('conftest', 'Метаданные проверены по локальной политике.');
}
