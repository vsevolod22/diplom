import * as Tabs from '@radix-ui/react-tabs';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleMinus,
  CircleX,
  FileDown,
  TriangleAlert,
} from 'lucide-react';
import { useState } from 'react';
import type { ArchiveCheck, ArchiveReport, CheckId } from '@/shared/api/scans/archiveTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';

const names: Record<CheckId, string> = {
  user: 'Пользователь образа',
  packages: 'Инструменты разработки',
  permissions: 'Права доступа',
  base: 'Поддержка базовой ОС',
  secrets: 'Ключи и файлы',
  healthcheck: 'HEALTHCHECK',
  layers: 'Эффективность слоёв',
  policy: 'Политика безопасности',
  trivy: 'Trivy',
  grype: 'Grype',
  syft: 'Syft',
  hadolint: 'Hadolint',
  dockle: 'Dockle',
  clamav: 'ClamAV',
  cosign: 'Cosign',
  conftest: 'OPA / Conftest',
};
const checkStatus = {
  passed: ['Проверено', CircleCheck],
  findings: ['Есть замечания', TriangleAlert],
  partial: ['Частично', CircleMinus],
  failed: ['Ошибка', CircleX],
  unavailable: ['Недоступно', CircleMinus],
} as const;
const severity = {
  critical: 'Критично',
  high: 'Высокая',
  medium: 'Средняя',
  low: 'Низкая',
  info: 'Сведения',
};
const bytes = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const formatSize = (value: number) =>
  value < 1024
    ? `${value} Б`
    : value < 1024 ** 2
      ? `${bytes.format(value / 1024)} КиБ`
      : `${bytes.format(value / 1024 ** 2)} МиБ`;

function FindingList({ findings }: Pick<ArchiveCheck, 'findings'>) {
  return (
    <ul>
      {findings.map((row, index) => (
        <li key={index}>
          <span data-severity={row.severity}>{severity[row.severity]}</span>
          <div>
            {row.title}
            {row.detail ? <p>{row.detail}</p> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

const pageSize = 5;

function Vulnerabilities({ check }: { check: ArchiveCheck }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const query = search.trim().toLowerCase();
  const levels = Object.keys(severity) as (keyof typeof severity)[];
  const groups = [
    { key: 'all', label: 'Все', rows: check.findings },
    ...levels.map((level) => ({
      key: level,
      label: severity[level],
      rows: check.findings.filter((item) => item.severity === level),
    })),
  ].filter((group) => group.rows.length);

  return (
    <Tabs.Root defaultValue="all" onValueChange={() => setPage(0)} className="archive-vulns">
      <Tabs.List aria-label={`Опасность уязвимостей · ${names[check.id]}`}>
        {groups.map(({ key, label, rows }) => (
          <Tabs.Trigger key={key} value={key}>
            {label} · {rows.length}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <input
        type="search"
        aria-label={`Поиск уязвимостей · ${names[check.id]}`}
        placeholder="CVE, пакет или версия"
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setPage(0);
        }}
      />
      {groups.map(({ key, rows }) => {
        const matches = query
          ? rows.filter((row) => `${row.title} ${row.detail ?? ''}`.toLowerCase().includes(query))
          : rows;
        const start = page * pageSize;
        const end = Math.min(start + pageSize, matches.length);

        return (
          <Tabs.Content key={key} value={key}>
            {matches.length ? <FindingList findings={matches.slice(start, end)} /> : null}
            <div className="archive-vulns__pages">
              <span role="status">
                {matches.length ? `${start + 1}–${end} из ${matches.length}` : 'Совпадений нет.'}
              </span>
              {matches.length > pageSize ? (
                <>
                  <GuardedButton
                    variant="ghost"
                    aria-label="Предыдущая страница"
                    aria-disabled={!page}
                    onClick={() => setPage(page - 1)}
                  >
                    <ChevronLeft size={18} aria-hidden />
                  </GuardedButton>
                  <GuardedButton
                    variant="ghost"
                    aria-label="Следующая страница"
                    aria-disabled={end === matches.length}
                    onClick={() => setPage(page + 1)}
                  >
                    <ChevronRight size={18} aria-hidden />
                  </GuardedButton>
                </>
              ) : null}
            </div>
          </Tabs.Content>
        );
      })}
    </Tabs.Root>
  );
}

function CheckRow({ check }: { check: ArchiveCheck }) {
  const [label, Icon] = checkStatus[check.state];
  const [expanded, setExpanded] = useState(false);

  return (
    <details className="archive-check" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>
        <strong>{names[check.id]}</strong>
        <span data-state={check.state}>
          <Icon size={16} aria-hidden />
          {label}
          {check.findings.length > 0 ? ` · ${check.total ?? check.findings.length}` : null}
        </span>
        <ChevronDown size={16} aria-hidden />
      </summary>
      {expanded ? (
        <div className="archive-check__body">
          <p>{check.summary}</p>
          {check.id !== 'syft' && check.total && check.total > check.findings.length ? (
            <p>
              В отчёте сохранено {check.findings.length} из {check.total} замечаний.
            </p>
          ) : null}
          {check.findings.length > 0 &&
            (check.id === 'trivy' || check.id === 'grype' ? (
              <Vulnerabilities check={check} />
            ) : (
              <FindingList findings={check.findings} />
            ))}
        </div>
      ) : null}
    </details>
  );
}

function Inventory({ packages }: Pick<ArchiveReport, 'packages'>) {
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(25);
  const query = search.trim().toLowerCase();
  const results = query
    ? packages.filter((row) => `${row.name} ${row.version}`.toLowerCase().includes(query))
    : packages;

  return (
    <details className="archive-extra">
      <summary>Пакеты · {packages.length}</summary>
      <input
        type="search"
        aria-label="Поиск по пакетам"
        placeholder="Название или версия"
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setLimit(25);
        }}
      />
      {!results.length ? <p role="status">Совпадений нет.</p> : null}
      <ul>
        {results.slice(0, limit).map((p, i) => (
          <li key={i}>
            <strong>{p.name}</strong>{' '}
            <span>
              {p.version} · {p.type}
            </span>
          </li>
        ))}
      </ul>
      {results.length > 25 ? (
        <GuardedButton aria-disabled={limit >= results.length} onClick={() => setLimit((n) => n + 25)}>
          {limit >= results.length ? 'Все пакеты показаны' : 'Показать ещё'}
        </GuardedButton>
      ) : null}
    </details>
  );
}

function downloadReport(report: ArchiveReport) {
  const file = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = `oci-vision-${report.scanId}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function ArchiveResults({ report }: { report: ArchiveReport }) {
  const [findingsOnly, setFindingsOnly] = useState(false);
  const alerts = report.checks.filter((row) => row.state === 'findings' || row.findings.length > 0);
  const rows = findingsOnly ? alerts : report.checks;
  const groups = [
    { label: 'Образ', checks: rows.filter((c) => !tools.has(c.id)) },
    { label: 'Сканеры', checks: rows.filter((c) => tools.has(c.id)) },
  ];

  return (
    <>
      <div className="archive-view__identity">
        <div>
          <strong>
            {report.platform} · {formatSize(report.archiveBytes)}
          </strong>
          <div className="archive-digest">
            <span>ID образа</span> <code>{report.imageId}</code>
          </div>
        </div>
        <GuardedButton onClick={() => downloadReport(report)}>
          <FileDown size={17} aria-hidden />
          Скачать JSON
        </GuardedButton>
      </div>
      <div role="group" aria-label="Фильтр проверок" className="archive-filter">
        <button type="button" aria-pressed={!findingsOnly} onClick={() => setFindingsOnly(false)}>
          Все · {report.checks.length}
        </button>
        <button type="button" aria-pressed={findingsOnly} onClick={() => setFindingsOnly(true)}>
          С замечаниями · {alerts.length}
        </button>
      </div>
      {rows.length ? (
        <div className="archive-groups">
          {groups.map((group) =>
            group.checks.length ? (
              <section key={group.label}>
                <h2>{group.label}</h2>
                {group.checks.map((check) => (
                  <CheckRow key={check.id} check={check} />
                ))}
              </section>
            ) : null,
          )}
        </div>
      ) : (
        <p role="status">В выполненных проверках замечаний нет.</p>
      )}
      <div>
        <details className="archive-extra">
          <summary>Слои · {report.layers.length}</summary>
          <ol>
            {report.layers.map((layer, index) => (
              <li key={index}>
                <strong>
                  Слой {index + 1} · {formatSize(layer.size)}
                </strong>
                <span>
                  Файлов: {layer.files} · Заменено или удалено: {formatSize(layer.wastedBytes)}
                </span>
              </li>
            ))}
          </ol>
        </details>
        {report.packages.length ? <Inventory packages={report.packages} /> : null}
      </div>
    </>
  );
}

const tools = new Set<CheckId>([
  'trivy',
  'syft',
  'grype',
  'cosign',
  'hadolint',
  'dockle',
  'clamav',
  'conftest',
]);
