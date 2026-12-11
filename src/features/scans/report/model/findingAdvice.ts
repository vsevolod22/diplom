import {
  gitHubReportCommitIdentity,
  githubAdvisoryReference,
  githubStaticFileReference,
  githubStaticRule,
  type GitHubStaticCheck,
} from '@/shared/api/scans/githubReportExport';
import { canonicalGitHubCommitUrl, type GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { REPORT_RULE_ID_PATTERN } from '@/shared/api/scans/reportView';
import type { ScanFinding, ScanStatus, VulnFinding } from '@/shared/api/scans/scanTransport';
import { canonicalReferences } from '@/shared/api/scans/vulnAdvisory';
import { reportedFix } from './groupVulnerabilityFindings';

export type AdviceLink = { label: string; url: string };
export type FindingAdvice = {
  title: string;
  where: string;
  locationLink?: AdviceLink;
  action: string;
  why: string;
  source: string;
  links: AdviceLink[];
};

const severity = {
  CRITICAL: 'критическая',
  HIGH: 'высокая',
  MEDIUM: 'средняя',
  LOW: 'низкая',
  UNKNOWN: 'не определена',
} as const;
const systemPackageKinds = ['apk', 'deb', 'rpm'];
const packageVersion = /^[A-Za-z0-9][A-Za-z0-9._+~:!,-]{0,79}$/;
const noFixedVersion = 'Версия с исправлением не подтверждена. Сверьте бюллетень для своей ветки. Если ветка больше не получает обновления, выберите поддерживаемую версию.';
export const verifyImageFix =
  'Пересоберите образ или возьмите новую сборку у его издателя. Убедитесь, что в образ попали нужные версии пакетов, и повторите те же проверки для нового digest на той же платформе.';
export const reviewSecret =
  'Проверьте совпадение в своей системе, не раскрывая значение. Действующие ключи отзовите, пароли смените; затем удалите секрет из источника.';
export const imageSecretHiddenPath = 'Путь к файлу не сохраняется в отчёте.';
const removeGitHubSecret =
  `${reviewSecret} Удаление из текущей версии файла не удаляет секрет из старых коммитов: отдельно проверьте историю.`;

function advisoryContext(assessments: NonNullable<VulnFinding['advisory']>['assessments']) {
  const hasText = (item: (typeof assessments)[number]) => item.description.value || item.title.value;
  const item = assessments.find((row) => /^ru(?:-|$)/i.test(row.language ?? '') && hasText(row)) ??
    assessments.find((row) => row.description.value) ?? assessments.find(hasText);
  if (!item) return 'Описание причины не сохранено; подробности могут быть в записи об уязвимости.';
  const field = item.description.value ? item.description : item.title;
  const text = field.value ?? '';
  const chars = Array.from(text);
  const excerpt = chars.length > 300 ? `${chars.slice(0, 299).join('').trimEnd()}…` : text;
  const notes = [
    field.state === 'truncated' || chars.length > 300 ? 'фрагмент' : null,
    field.redacted ? 'часть текста скрыта' : null,
  ].filter(Boolean);
  return `По данным ${item.source === 'unknown' ? 'сканера' : item.source}: «${excerpt}»${notes.length ? ` (${notes.join(', ')})` : ''}.`;
}

export function imageVulnerabilityAdvice(finding: VulnFinding): FindingAdvice {
  const { cveId, ecosystem, packageName, installedVersion, advisory } = finding;
  const reported = reportedFix(finding);
  const fixedVersion = reported && packageVersion.test(reported) ? reported : null;
  const assessments = advisory?.assessments ?? [];
  const matching = assessments.filter((item) => fixedVersion !== null && item.fixedVersion === fixedVersion);
  const fixSources = [...new Set(
    matching.map(({ source }) => source).filter((source) => source !== 'unknown'),
  )];
  const versions = [...new Set(assessments.flatMap((item) => item.fixedVersion ?? []))];
  const conflictingFix = advisory?.conflicts.includes('fixedVersion') ||
    versions.length > 1 || (versions.length === 1 && fixedVersion !== null && versions[0] !== fixedVersion);
  const links: AdviceLink[] = canonicalReferences(cveId).map(({ authority, url }) => ({
    label: authority === 'cve' ? 'CVE.org · открыть запись' : 'NVD · открыть запись',
    url,
  }));
  const toolchain = ecosystem === 'gomod' && (packageName === 'stdlib' || packageName === 'toolchain');
  const update = toolchain
    ? 'Обновите сборочный Go до подтверждённой версии и пересоберите программу, которая входит в образ.'
    : 'Обновите пакет до подтверждённой версии и пересоберите образ или выберите обновлённую сборку издателя.';
  const verify = systemPackageKinds.includes(ecosystem)
    ? 'Сверьте исправление с бюллетенем для своей ветки дистрибутива.'
    : 'Сверьте исправление с бюллетенем для своей ветки.';
  let action = noFixedVersion;
  let source = 'Сохранённые данные сканера.';
  if (conflictingFix) {
    const candidates = [...new Set([...(fixedVersion ? [fixedVersion] : []), ...versions])];
    action = `Источники расходятся${candidates.length > 1 ? `: в сохранённых данных указаны ${candidates.join(', ')}` : ''}. ${verify} ${update}`;
  } else if (fixedVersion) {
    action = fixedVersion === installedVersion
      ? `Сканер указал уже установленную версию ${installedVersion}. ${verify}`
      : `Сканер указал ${fixedVersion} для ${toolchain ? 'сборочного Go' : packageName} (сейчас ${installedVersion}). ${verify} ${update}`;
    if (fixSources.length > 0) source = `Такую версию указали: ${fixSources.join(', ')}.`;
    else if (matching.length > 0) source = 'Версия указана в сохранённой записи, её источник не установлен.';
    else source = 'Версия указана сканером без совпадающей версии в сохранённых записях источников.';
  } else if (versions.length === 1) {
    action = `В сохранённой записи указана версия ${versions[0]}. ${verify} ${update}`;
  }

  const incomplete = advisory?.state !== 'available' || advisory.conflictState === 'unknown' ||
    advisory.limitations.includes('invalid_metadata');
  if (incomplete && (fixedVersion || versions.length || conflictingFix)) {
    source += ' Данные источников неполны.';
  }
  const differentSeverity = advisory?.conflicts.includes('severity') ||
    assessments.some((item) => item.severity && item.severity !== 'UNKNOWN' && item.severity !== finding.severity);
  const otherRatings = [...new Set(assessments.flatMap((item) => item.severity ? [severity[item.severity]] : []))];
  const severityNote = differentSeverity
    ? ` Оценки источников отличаются${otherRatings.length ? `: ${otherRatings.join(', ')}` : ''}.`
    : '';
  return {
    title: `${cveId} · ${packageName}`,
    where: `Пакет ${packageName} ${installedVersion} (${ecosystem}) в составе проверенного образа.`,
    action,
    why: `Сканер связал установленную версию с ${cveId}. Оценка в отчёте: ${severity[finding.severity]}.${severityNote} ${advisoryContext(assessments)}`,
    source,
    links,
  };
}

export function imageConfigurationAdvice(finding: NonNullable<ScanStatus['config']>['findings'][number]): FindingAdvice {
  return {
    title: finding.classification === 'DEFAULT_ROOT' ? 'Пользователь не задан: используется root' : 'В образе указан UID 0 (root)',
    where: `Поле USER в метаданных образа (${finding.location}).`,
    action: 'Укажите в Dockerfile ненулевой числовой UID через USER. Пересоберите образ и проверьте пользователя процесса и доступ к нужным файлам.',
    why: 'По умолчанию процесс получит права root внутри контейнера. С непривилегированным пользователем приложение получит меньше прав.',
    source: `Правило ${finding.ruleId}. Проверены метаданные образа; права работающего контейнера не проверялись.`,
    links: [{ label: 'Docker · инструкция USER', url: 'https://docs.docker.com/reference/dockerfile/#user' }],
  };
}

export function imageSecretRule(ruleId: string) {
  return {
    label: /^rule-[a-f0-9]{16}$/.test(ruleId) ? 'Код правила сканера (хеш)' : 'Код правила сканера',
    value: REPORT_RULE_ID_PATTERN.test(ruleId) ? ruleId : 'не указан',
  };
}

export function imageSecretAdvice(finding: ScanFinding): FindingAdvice {
  const rule = imageSecretRule(finding.ruleId);
  const line = finding.line == null ? 'Номер строки неизвестен' : `Строка ${finding.line}`;
  const id = /^secret-\d{1,6}-\d{1,6}$/.test(finding.findingId) ? ` · ID находки: ${finding.findingId}` : '';
  return {
    title: finding.category === 'secret' ? 'Возможный секрет' : 'Совпадение по правилу сканера',
    where: `${line}. ${imageSecretHiddenPath}`,
    action: finding.category === 'secret' ? `${reviewSecret} Пересоберите образ без него.` : 'Сверьте совпадение в сохранённом отчёте.',
    why: 'Найдено совпадение по правилу сканера. Значение совпадения и его действительность отчёт не подтверждает.',
    source: `${rule.label}: ${rule.value}${id}.`,
    links: [],
  };
}

export function gitHubVulnerabilityAdvice(
  finding: GitHubSourceReport['vulnerabilities']['findings'][number],
  commitUrl: string,
): FindingAdvice {
  const { id, packageName, installedVersion, manifest, fixedVersion, fixedVersions } = finding;
  const reference = githubAdvisoryReference(id);
  const commit = canonicalGitHubCommitUrl(commitUrl);
  const target = commit ? gitHubReportCommitIdentity(commit) : null;
  const path = manifest.split('/');
  const lockfileUrl = target && path.every((part) => part && part !== '.' && part !== '..' && !/[\\\ud800-\udfff]/u.test(part))
    ? `${target.repositoryUrl}/blob/${target.sha}/${path.map(encodeURIComponent).join('/')}`
    : null;
  const reported = fixedVersions?.join(', ') ?? fixedVersion;
  const action = reported
    ? `Сканер указал для ${packageName}: ${reported} (сейчас ${installedVersion}). Сверьте исправление с бюллетенем для своей ветки. После обновления пакета пересоздайте lock-файл своим менеджером пакетов.`
    : noFixedVersion;
  return {
    title: `${reference?.id ?? id} · ${packageName}`,
    where: `Lock-файл: ${manifest} · ${packageName}@${installedVersion}`,
    ...(lockfileUrl ? { locationLink: { label: 'Открыть файл в проверенном коммите', url: lockfileUrl } } : {}),
    action,
    why: `Версия из lock-файла связана с ${reference?.id ?? id}. Серьёзность: ${severity[finding.severity]}.`,
    source: 'Сохранённая проверка зависимостей npm. Бюллетень содержит сведения о затронутых версиях.',
    links: reference ? [{ label: `Бюллетень ${reference.id}`, url: reference.url }] : [],
  };
}

export function gitHubStaticAdvice(check: GitHubStaticCheck, finding: GitHubSourceReport[GitHubStaticCheck]['findings'][number]): FindingAdvice {
  const rule = githubStaticRule(check, finding.ruleId);
  const file = githubStaticFileReference(finding.path);
  const where = file ? `ID файла: ${file}` : 'Путь скрыт';
  const isSecret = check === 'secrets';
  const action = isSecret
    ? (rule.id === 'secrets-unrecognized-rule' ? 'Сверьте совпадение в проверенном коммите.' : removeGitHubSecret)
    : rule.id === 'dockerfile-root-user'
      ? 'Проверьте итоговый USER нужного этапа Dockerfile и параметры запуска. Если остаётся root, задайте ненулевой UID, пересоберите образ и проверьте пользователя процесса.'
      : rule.id === 'compose-privileged'
        ? 'Уберите privileged: true из сервиса Compose. Если нужны дополнительные права, выдайте только необходимые.'
        : 'Сверьте замечание с настройкой сборки в проверенном коммите.';
  return {
    title: rule.label,
    where: `${where}${finding.line === null ? '' : ` · строка ${finding.line}`}`,
    action,
    why: isSecret
      ? (rule.id === 'secrets-unrecognized-rule' ? 'Детали правила поиска секрета не сохранены.' : 'Обнаружено совпадение по формату. Действительность ключа не проверялась.')
      : rule.id === 'compose-privileged' ? 'Привилегированный режим даёт контейнеру расширенный доступ к системе хоста.'
        : rule.id === 'dockerfile-root-user' ? 'Инструкция выбирает root в этом месте Dockerfile. Последующие инструкции, этапы сборки и параметры запуска могут его переопределить.'
          : 'Замечание получено при статической проверке Dockerfile и Compose.',
    source: `Правило: ${rule.id}.`,
    links: [],
  };
}
