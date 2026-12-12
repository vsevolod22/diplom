import { gitHubStaticAdvice, gitHubVulnerabilityAdvice } from '@/features/scans/report/model/findingAdvice';
import { gitHubReportCommitIdentity } from '@/shared/api/scans/githubReportExport';
import { canonicalGitHubCommitUrl, type GitHubScan, type GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import type { ReportDocument } from './reportDocument';

function dependencyAdvice(finding: GitHubSourceReport['vulnerabilities']['findings'][number], commitUrl: string) {
  const advice = gitHubVulnerabilityAdvice(finding, commitUrl);
  // The PDF font covers Latin and Cyrillic. For other scripts retain the exact,
  // copyable path via GitHub's URL representation instead of drawing missing glyphs.
  if (!advice.locationLink || /^[\u0020-\u007e\u00a0-\u024f\u0370-\u052f]+$/u.test(finding.manifest)) return advice;
  const path = finding.manifest.split('/').map(encodeURIComponent).join('/');
  return { ...advice, where: `Lock-файл (путь в URL-кодировке): ${path} · ${finding.packageName}@${finding.installedVersion}` };
}

function reportCheck(
  label: string,
  outcome: GitHubSourceReport['vulnerabilities']['outcome'],
  count: number,
  inventory = false,
): ReportDocument['coverage'][number] {
  if (outcome === 'checked') {
    return {
      label,
      result: `${inventory ? 'Записей в lock-файлах' : 'Находок в проверенной области'}: ${count}`,
      tone: !inventory && count > 0 ? 'warning' : 'ok',
    };
  }
  const result = outcome === 'partial' ? `Частично · ${count > 0 ? `сохранено записей: ${count}` : 'итог неизвестен'}`
    : outcome === 'unsupported' ? 'Не поддерживается' : 'Проверка не выполнена';
  return { label, result, tone: 'warning' };
}

export function prepareGitHubReport(scan: GitHubScan): ReportDocument {
  const { report } = scan;
  if (!report) throw new Error('No saved GitHub report');
  const commitUrl = canonicalGitHubCommitUrl(report.commitUrl);
  if (!commitUrl) throw new Error('Invalid saved commit URL');
  const { repositoryUrl, sha } = gitHubReportCommitIdentity(commitUrl);
  const { vulnerabilities, dependencies, configuration, secrets } = report;
  const plan: string[] = [];
  if (secrets.findings.length) plan.push('Проверьте возможные секреты. Отзовите действующие ключи и уберите их из источника.');
  if (vulnerabilities.findings.length) plan.push('Обновите уязвимые зависимости с учётом исправленных версий в бюллетенях. Пересоздайте затронутые lock-файлы.');
  if (configuration.findings.length) plan.push('Проверьте инструкции USER Dockerfile и расширенные права в Compose по замечаниям ниже.');
  if (plan.length) plan.push('Зафиксируйте изменения новым коммитом и повторите проверку этого коммита.');
  else plan.push('Сверьте охват ниже. Пропущенные файлы и неподдержанные проверки не дают заключения об отсутствии проблем.');

  return {
    filename: `oci-github-report-${sha.slice(0, 12)}.pdf`,
    title: 'Отчёт о проверке коммита GitHub',
    label: 'СОХРАНЁННАЯ ПРОВЕРКА · GITHUB',
    target: repositoryUrl.slice('https://github.com/'.length),
    targetLink: { label: 'Открыть проверенный коммит', url: commitUrl },
    facts: [
      { label: 'Итог', value: scan.state === 'completed' ? 'Проверка завершена' : 'Завершено с неполными результатами' },
      { label: 'SHA коммита', value: sha },
      { label: 'ID проверки', value: scan.scanId },
      { label: 'Дата проверки (UTC)', value: report.checkedAt.replace('T', ' ') },
      { label: 'Файлы архива', value: `Доступно для анализа: ${report.inspectedFiles} из ${report.trackedFiles}; пропущено: ${report.omittedFiles}.` },
      { label: 'SHA-256 архива', value: report.archiveSha256 },
      ...(vulnerabilities.dbUpdatedAt ? [{ label: 'База уязвимостей', value: `Обновлена ${vulnerabilities.dbUpdatedAt}` }] : []),
    ],
    coverage: [
      vulnerabilities.outcome === 'checked' && dependencies.lockfiles.length === 0
        ? { label: 'Уязвимости npm', result: 'Нет lock-файлов для проверки', tone: 'warning' }
        : reportCheck('Уязвимости npm', vulnerabilities.outcome, vulnerabilities.findings.length),
      reportCheck('Возможные секреты', secrets.outcome, secrets.findings.length),
      reportCheck('Конфигурация', configuration.outcome, configuration.findings.length),
      reportCheck('Зависимости npm', dependencies.outcome, dependencies.packages.length, true),
    ],
    plan,
    findings: [
      { title: 'Возможные секреты', rows: secrets.findings.map((item) => ({
        ...gitHubStaticAdvice('secrets', item),
        where: 'Место совпадения доступно в сохранённом отчёте на сайте.',
      })) },
      { title: 'Уязвимости зависимостей', rows: vulnerabilities.findings.map((item) => dependencyAdvice(item, commitUrl)) },
      { title: 'Конфигурация', rows: configuration.findings.map((item) => gitHubStaticAdvice('configuration', item)) },
    ],
    notes: [
      'В PDF входят сохранённые находки без фильтров интерфейса. Состав зависимостей выгружается отдельно в CycloneDX.',
      'Места возможных секретов не включены в PDF. Для замечаний к конфигурации указаны доступные номера строк и ID файлов.',
      'Проверка относится к этому коммиту: анализ пакетов ограничен npm lock-файлами, а конфигурации — Dockerfile и Compose.',
    ],
  };
}
