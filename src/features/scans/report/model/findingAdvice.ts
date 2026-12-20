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
export type FindingAdviceDescription = {
  assessment: string;
  quote: string | null;
  source: string | null;
  notes: string[];
  fallback: string;
};
export type FindingAdvice = {
  title: string;
  where: string;
  locationLink?: AdviceLink;
  action: string;
  applicability?: string;
  why: string;
  source: string;
  links: AdviceLink[];
  description?: FindingAdviceDescription;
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
const noFixedVersion =
  'Версия с исправлением не подтверждена. Сверьте бюллетень для своей ветки. Если ветка больше не получает обновления, выберите поддерживаемую версию.';
export const verifyImageFix =
  'Пересоберите образ или возьмите новую сборку у его издателя. Убедитесь, что в образ попали нужные версии пакетов, и повторите те же проверки для нового digest на той же платформе.';
export const reviewSecret = 'Действующие ключи отзовите, пароли смените; затем удалите секрет из источника.';
export const imageSecretLocalStep =
  'Найдите совпадение локально: проверьте исходники и Dockerfile сборки, затем распакованные слои образа тем же сканером и правилом поиска секретов. Значение не копируйте в отчёт, чат или задачи.';
export const imageSecretHiddenPath = 'Путь к файлу не сохраняется в отчёте.';
const removeGitHubSecret = `${reviewSecret} Удаление из текущей версии файла не удаляет секрет из старых коммитов: отдельно проверьте историю.`;

function selectAdvisoryAssessment(assessments: NonNullable<VulnFinding['advisory']>['assessments']) {
  const hasText = (item: (typeof assessments)[number]) => item.description.value || item.title.value;

  return (
    assessments.find((row) => /^ru(?:-|$)/i.test(row.language ?? '') && hasText(row)) ??
    assessments.find((row) => row.description.value) ??
    assessments.find(hasText)
  );
}

const advisoryDescriptionFallback =
  'Описание причины не сохранено; подробности могут быть в записи об уязвимости.';
function advisoryDescriptionParts(assessments: NonNullable<VulnFinding['advisory']>['assessments']) {
  const item = selectAdvisoryAssessment(assessments);

  if (!item) {
    return { quote: null, source: null, notes: [], fallback: advisoryDescriptionFallback };
  }

  const field = item.description.value ? item.description : item.title;
  const text = field.value ?? '';
  const chars = Array.from(text);
  const excerpt = chars.length > 300 ? `${chars.slice(0, 299).join('').trimEnd()}…` : text;
  const notes = [
    field.state === 'truncated' || chars.length > 300 ? 'фрагмент' : null,
    field.redacted ? 'часть текста скрыта' : null,
  ].filter((note): note is string => Boolean(note));

  return {
    quote: excerpt,
    source: item.source === 'unknown' ? 'сканер' : item.source,
    notes,
    fallback: advisoryDescriptionFallback,
  };
}

function advisoryContext(assessments: NonNullable<VulnFinding['advisory']>['assessments']) {
  const parts = advisoryDescriptionParts(assessments);

  if (parts.quote === null) {
    return parts.fallback;
  }

  return `По данным ${parts.source}: «${parts.quote}»${parts.notes.length ? ` (${parts.notes.join(', ')})` : ''}.`;
}

export function imageVulnerabilityAdvice(finding: VulnFinding): FindingAdvice {
  const { cveId, ecosystem, packageName, installedVersion, advisory } = finding;
  const reported = reportedFix(finding);
  const fixedVersion = reported && packageVersion.test(reported) ? reported : null;
  const assessments = advisory?.assessments ?? [];
  const matching = assessments.filter((item) => fixedVersion !== null && item.fixedVersion === fixedVersion);
  const fixSources = [
    ...new Set(matching.map(({ source }) => source).filter((source) => source !== 'unknown')),
  ];
  const versions = [...new Set(assessments.flatMap((item) => item.fixedVersion ?? []))];
  const conflictingFix =
    advisory?.conflicts.includes('fixedVersion') ||
    versions.length > 1 ||
    (versions.length === 1 && fixedVersion !== null && versions[0] !== fixedVersion);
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
    action = `Источники расходятся по исправлению. ${candidates.length ? `Указанные версии: ${candidates.join(', ')}. ` : ''}${verify} ${update}`;
  } else if (fixedVersion) {
    action =
      fixedVersion === installedVersion
        ? `Сканер указал уже установленную версию ${installedVersion}. ${verify}`
        : `Сканер указал ${fixedVersion} как версию с исправлением для ${toolchain ? 'сборочного Go' : packageName}. ${verify} ${update}`;

    if (fixSources.length > 0) {
      source = `Такую версию указали: ${fixSources.join(', ')}.`;
    } else if (matching.length > 0) {
      source = 'Версия указана в сохранённой записи, её источник не установлен.';
    } else {
      source = 'Версия указана сканером без совпадающей версии в сохранённых записях источников.';
    }
  } else if (versions.length === 1) {
    action = `Версия с исправлением в сохранённой записи источника: ${versions[0]}. ${verify} ${update}`;
  }

  const incomplete =
    advisory?.state !== 'available' ||
    advisory.conflictState === 'unknown' ||
    advisory.limitations.includes('invalid_metadata');

  if (incomplete && (fixedVersion || versions.length || conflictingFix)) {
    source += ' Данные источников неполны.';
  }

  const differentSeverity =
    advisory?.conflicts.includes('severity') ||
    assessments.some(
      (item) => item.severity && item.severity !== 'UNKNOWN' && item.severity !== finding.severity,
    );
  const otherRatings = [
    ...new Set(assessments.flatMap((item) => (item.severity ? [severity[item.severity]] : []))),
  ];
  const severityNote = differentSeverity
    ? ` Оценки источников отличаются${otherRatings.length ? `: ${otherRatings.join(', ')}` : ''}.`
    : '';
  const quoted = selectAdvisoryAssessment(assessments);
  const hasQuote = Boolean(quoted && (quoted.description.value || quoted.title.value));
  const applicability = hasQuote
    ? `Сканер сопоставил ${cveId} с установленным пакетом ${packageName} ${installedVersion}. ` +
      'Упомянутые в бюллетене компоненты, версии и запущенные службы в образе не подтверждены этой цитатой. ' +
      'Применимость сценария из бюллетеня к этой сборке проверьте по первоисточнику и составу образа.'
    : null;
  const assessment = `Оценка в отчёте: ${severity[finding.severity]}.${severityNote}`;

  return {
    title: `${cveId} · ${packageName}`,
    where: `Пакет ${packageName} ${installedVersion} (${ecosystem}) в составе проверенного образа.`,
    action,
    ...(applicability ? { applicability } : {}),
    why: `Сканер связал установленную версию с ${cveId}. ${assessment} ${advisoryContext(assessments)}`,
    source,
    links,
    description: { assessment, ...advisoryDescriptionParts(assessments) },
  };
}

export function imageConfigurationAdvice(
  finding: NonNullable<ScanStatus['config']>['findings'][number],
): FindingAdvice {
  return {
    title:
      finding.classification === 'DEFAULT_ROOT'
        ? 'USER не задан: по умолчанию root'
        : 'В образе указан UID 0 (root)',
    where: `Поле USER в метаданных образа (${finding.location}).`,
    action:
      'Укажите в Dockerfile ненулевой числовой UID через USER. Пересоберите образ и проверьте пользователя процесса и доступ к нужным файлам.',
    why: 'Настройка образа выбирает root внутри контейнера по умолчанию. Фактический пользователь процесса зависит от параметров запуска.',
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
    action:
      finding.category === 'secret'
        ? `${imageSecretLocalStep} ${reviewSecret} Пересоберите образ без него.`
        : `${imageSecretLocalStep} Сверьте совпадение в сохранённом отчёте.`,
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
  const lockfileUrl =
    target && path.every((part) => part && part !== '.' && part !== '..' && !/[\\\ud800-\udfff]/u.test(part))
      ? `${target.repositoryUrl}/blob/${target.sha}/${path.map(encodeURIComponent).join('/')}`
      : null;
  const reported = fixedVersions?.join(', ') ?? fixedVersion;
  const action = reported
    ? `В lock-файле: ${packageName}@${installedVersion}. ${fixedVersions ? 'Версии' : 'Версия'} с исправлением по данным сканера: ${reported}. Сверьте исправление с бюллетенем для своей ветки. После обновления пакета пересоздайте lock-файл своим менеджером пакетов.`
    : noFixedVersion;

  return {
    title: `${reference?.id ?? id} · ${packageName}`,
    where: `Lock-файл: ${manifest} · ${packageName}@${installedVersion}`,
    ...(lockfileUrl
      ? { locationLink: { label: 'Открыть файл в проверенном коммите', url: lockfileUrl } }
      : {}),
    action,
    why: `Версия из lock-файла связана с ${reference?.id ?? id}. Серьёзность: ${severity[finding.severity]}.`,
    source: 'Сохранённая проверка зависимостей npm. Бюллетень содержит сведения о затронутых версиях.',
    links: reference ? [{ label: `Бюллетень ${reference.id}`, url: reference.url }] : [],
  };
}

export function gitHubStaticAdvice(
  check: GitHubStaticCheck,
  finding: GitHubSourceReport[GitHubStaticCheck]['findings'][number],
): FindingAdvice {
  const rule = githubStaticRule(check, finding.ruleId);
  const file = githubStaticFileReference(finding.path);
  const where = file ? `ID файла: ${file}` : 'Путь скрыт';
  const isSecret = check === 'secrets';
  const action = isSecret
    ? rule.id === 'secrets-unrecognized-rule'
      ? 'Сверьте совпадение в проверенном коммите.'
      : removeGitHubSecret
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
      ? rule.id === 'secrets-unrecognized-rule'
        ? 'Детали правила поиска секрета не сохранены.'
        : 'Обнаружено совпадение по формату. Действительность ключа не проверялась.'
      : rule.id === 'compose-privileged'
        ? 'Привилегированный режим даёт контейнеру расширенный доступ к системе хоста.'
        : rule.id === 'dockerfile-root-user'
          ? 'Инструкция выбирает root в этом месте Dockerfile. Последующие инструкции, этапы сборки и параметры запуска могут его переопределить.'
          : 'Замечание получено при статической проверке Dockerfile и Compose.',
    source: `Правило: ${rule.id}.`,
    links: [],
  };
}
