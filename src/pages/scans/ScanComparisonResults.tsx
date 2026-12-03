import { useId, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { coverageLabel } from '@/features/scans/report/outcomeLabel';
import { stateLabels } from '@/features/scans/scanStateLabels';
import {
  canReassessCve,
  compareCveReassessment,
  compareInventories,
  compareVulnerabilities,
  type ScanSnapshot,
  type VulnRow,
  evaluateReleaseDecision,
} from '@/features/scans/comparison/analysis';
import type { Check, SbomRow } from '@/features/saved-report';
import { pinnedTarget } from '@/features/saved-report/target';
import { ScanPackageComparison } from './ScanPackageComparison';
import { ScanReleaseSummary } from './ScanReleaseSummary';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children ?? 'Не сохранено'}</dd>
    </div>
  );
}

const checkNames = { vuln: 'CVE', sbom: 'SBOM' } as const;
const checkTypes = ['vuln', 'sbom'] as const;
function ScanPassport({
  side,
  snapshot,
  listPath,
  selector,
}: {
  side: 'A' | 'B';
  snapshot: ScanSnapshot;
  listPath: string;
  selector?: string;
}) {
  const { status } = snapshot;
  const target = pinnedTarget(status);
  const vuln = status.perCheck?.vuln;
  const db = vuln?.db;
  const os = snapshot.sbom?.metadata.os;
  const code = (value?: string | null) => (value ? <code>{value}</code> : null);
  return (
    <section className="scan-compare__passport" aria-label={`Паспорт ${side}`}>
      <header>
        <span className="scan-compare__marker" aria-hidden="true">
          {side}
        </span>
        <div>
          <h3>{side === 'A' ? 'Исходная проверка' : 'Повторная проверка'}</h3>
          <p>{stateLabels[status.state]}</p>
        </div>
      </header>
      <dl className="scan-compare__passport-facts">
        <Field label="Репозиторий">{code(target?.repository)}</Field>
        <Field label="Digest">{code(status.digest)}</Field>
        {selector && selector !== status.imageReference ? (
          <Field label="Подпись в истории">{code(selector)}</Field>
        ) : null}
        <Field label="Платформа">{code(status.platform)}</Field>
        {os ? <Field label="ОС (SBOM)">{`${os.name} ${os.version}`}</Field> : null}
        {checkTypes.map((check: Check) => (
          <Field key={check} label={checkNames[check]}>
            {status.checks && !status.checks.includes(check)
              ? 'Не запрашивалось'
              : coverageLabel(status.perCheck?.[check])}
          </Field>
        ))}
      </dl>
      <details className="scan-compare__passport-details">
        <summary>Параметры проверки</summary>
        <dl>
          <Field label="ID проверки">{code(status.scanId)}</Field>
          <Field label="Профиль">{code(status.profile)}</Field>
          {checkTypes.map((check) => {
            const item = status.perCheck?.[check];
            if (!item) return null;
            return (
              <Field key={check} label={`${checkNames[check]}: время / методика`}>
                <span className="scan-compare__stack">
                  {item.checkedAt ? (
                    <time dateTime={item.checkedAt}>
                      {item.checkedAt
                        .replace('T', ' ')
                        .replace(/\.\d+Z$/, ' UTC')
                        .replace(/Z$/, ' UTC')}
                    </time>
                  ) : (
                    'Время не сохранено'
                  )}
                  <span>Сканер: {code(item.scannerVersion) ?? 'не сохранён'}</span>
                  <span>Набор проверок и нормализации: {code(item.checksVersion) ?? 'не сохранён'}</span>
                </span>
              </Field>
            );
          })}
          <Field label="Охват CVE">{`ОС: ${coverageLabel(vuln?.os)}; Node.js: ${coverageLabel(vuln?.node)}`}</Field>
          <Field label="Релиз базы CVE">{code(db?.manifestDigest)}</Field>
          {db ? <Field label="SHA-256 базы">{code(db.dbSha256)}</Field> : null}
          {vuln?.resultContractVersion ? (
            <Field label="Контракт и политика CVE">
              <span className="scan-compare__stack">
                <span>Версия {vuln.resultContractVersion}</span>
                {code(vuln.dbPolicy?.policy)}
              </span>
            </Field>
          ) : null}
        </dl>
      </details>
      <Link className="workbench-v2__text-link" to={`${listPath}/${encodeURIComponent(status.scanId)}`}>
        Открыть отчёт {side}
      </Link>
    </section>
  );
}

function DeltaGroup<T extends { key: string }>({
  label,
  rows,
  render,
}: {
  label: string;
  rows: readonly T[];
  render: (row: T) => ReactNode;
}) {
  const [limit, setLimit] = useState(10);
  if (!rows.length)
    return (
      <p className="scan-compare__group scan-compare__group--empty">
        <span>{label}</span>
        <strong>0</strong>
      </p>
    );
  return (
    <details className="scan-compare__group">
      <summary>
        <span>{label}</span>
        <strong>{rows.length}</strong>
      </summary>
      <ul>
        {rows.slice(0, limit).map((item) => (
          <li key={item.key}>{render(item)}</li>
        ))}
      </ul>
      {rows.length > 10 ? (
        <button
          type="button"
          className="scan-button scan-button--ghost"
          aria-disabled={limit >= rows.length || undefined}
          onClick={() => {
            if (limit < rows.length) setLimit((value) => value + 10);
          }}
        >
          {limit < rows.length ? 'Показать ещё' : 'Все записи показаны'}{' '}
          <span className="sr-only">({label})</span>
        </button>
      ) : null}
    </details>
  );
}

const vulnTitle = (row: VulnRow) => (
  <strong>
    <code>{row.cveId}</code>{' '}
    <span>
      {row.ecosystem} / {row.packageName}
    </span>
  </strong>
);
const sbomTitle = (row: SbomRow) => (
  <strong>
    {row.ecosystem} / {row.name}
  </strong>
);
const version = (before: string, after?: string) => (
  <code>
    {before}
    {after && before !== after ? ` → ${after}` : ''}
  </code>
);
const vulnValue = (row: VulnRow) => `${row.installedVersion} / ${row.severity}`;

type Reassessment = { active: boolean; toggleTo: string };

function CveDelta({
  result,
  reassessment,
  offerReassessment,
}: {
  result: ReturnType<typeof compareVulnerabilities>;
  reassessment: Reassessment;
  offerReassessment: boolean;
}) {
  const reevaluating = reassessment.active;
  return (
    <section aria-labelledby="compare-cve" className="scan-compare__delta">
      <h2 id="compare-cve">{reevaluating ? 'Переоценка одной сборки (CVE)' : 'Уязвимости (CVE)'}</h2>
      {reevaluating ? (
        <Link className="workbench-v2__text-link scan-compare__inline-link" to={reassessment.toggleTo}>
          Обычное сравнение CVE
        </Link>
      ) : null}
      {result.delta ? (
        <>
          <p>
            {reevaluating
              ? 'Digest сборки один и тот же, релизы базы различаются. Ниже — различия между отчётами, а не изменения образа.'
              : 'Сравниваются записи «CVE × пакет», а не число уникальных CVE.'}
          </p>
          <div>
            <DeltaGroup
              label={reevaluating ? 'Только в B' : 'Появилось'}
              rows={result.delta.added}
              render={({ row }) => (
                <>
                  {vulnTitle(row)}
                  <p>{vulnValue(row)}</p>
                </>
              )}
            />
            <DeltaGroup
              label={reevaluating ? 'Только в A' : 'Больше не обнаружено'}
              rows={result.delta.removed}
              render={({ row }) => (
                <>
                  {vulnTitle(row)}
                  <p>{vulnValue(row)}</p>
                </>
              )}
            />
            <DeltaGroup
              label={reevaluating ? 'В обоих отчётах' : 'Сохранилось'}
              rows={[...result.delta.changed, ...result.delta.unchanged]}
              render={({ before, after }) => (
                <>
                  {vulnTitle(after)}
                  <p>
                    Версия: {version(before.installedVersion, after.installedVersion)}; опасность:{' '}
                    {version(before.severity, after.severity)}
                  </p>
                </>
              )}
            />
            {result.delta.ambiguous.length ? (
              <DeltaGroup
                label="Не сопоставлено: несколько записей"
                rows={result.delta.ambiguous}
                render={({ before, after }) => (
                  <>
                    {vulnTitle(before[0] ?? after[0])}
                    <p>
                      A: {before.map(vulnValue).join(', ') || 'нет записей'}
                      <br />
                      B: {after.map(vulnValue).join(', ') || 'нет записей'}
                    </p>
                  </>
                )}
              />
            ) : null}
          </div>
          {result.excluded.some(Boolean) ? (
            <p>
              Другие advisory ID не входят в дельту CVE: A — {result.excluded[0]}, B — {result.excluded[1]}.
            </p>
          ) : null}
          {!reevaluating ? <p>«Больше не обнаружено» не означает «исправлено».</p> : null}
        </>
      ) : (
        <p>
          <strong>Несопоставимо.</strong> {result.reason}
        </p>
      )}
      {offerReassessment ? (
        <Link className="workbench-v2__text-link scan-compare__inline-link" to={reassessment.toggleTo}>
          Посмотреть переоценку той же сборки
        </Link>
      ) : null}
    </section>
  );
}

function SbomDelta({ result }: { result: ReturnType<typeof compareInventories> }) {
  return (
    <section aria-labelledby="compare-sbom" className="scan-compare__delta">
      <h2 id="compare-sbom">Состав пакетов (SBOM)</h2>
      {result.delta ? (
        <>
          <div>
            <DeltaGroup
              label="Добавлено"
              rows={result.delta.added}
              render={({ row }) => (
                <>
                  {sbomTitle(row)}
                  <p>{version(row.version)}</p>
                </>
              )}
            />
            <DeltaGroup
              label="Удалено"
              rows={result.delta.removed}
              render={({ row }) => (
                <>
                  {sbomTitle(row)}
                  <p>{version(row.version)}</p>
                </>
              )}
            />
            <DeltaGroup
              label="Сменилась версия"
              rows={result.delta.changed}
              render={({ before, after }) => (
                <>
                  {sbomTitle(after)}
                  <p>{version(before.version, after.version)}</p>
                </>
              )}
            />
            {result.delta.ambiguous.length ? (
              <DeltaGroup
                label="Не сопоставлено: несколько записей"
                rows={result.delta.ambiguous}
                render={({ before, after }) => (
                  <>
                    {sbomTitle(before[0] ?? after[0])}
                    <p>
                      A: {before.map((row) => row.version).join(', ') || 'нет записей'}
                      <br />
                      B: {after.map((row) => row.version).join(', ') || 'нет записей'}
                    </p>
                  </>
                )}
              />
            ) : null}
          </div>
          <p>Без изменений: {result.delta.unchanged.length}.</p>
        </>
      ) : (
        <p>
          <strong>Несопоставимо.</strong> {result.reason}
        </p>
      )}
    </section>
  );
}

export function ScanComparisonResults({
  snapshots: [a, b],
  listPath,
  selectors,
  actions,
  reassessment,
  followup,
  supplement,
}: {
  snapshots: readonly [ScanSnapshot, ScanSnapshot];
  listPath: string;
  selectors: readonly [string | undefined, string | undefined];
  actions: ReactNode;
  reassessment: Reassessment;
  followup?: ReactNode;
  supplement?: ReactNode;
}) {
  const [mode, setMode] = useState<'categories' | 'packages'>('categories');
  const outputId = useId();
  const reevaluating = reassessment.active;
  const targetA = pinnedTarget(a.status);
  const targetB = pinnedTarget(b.status);
  const canSwitchMode = !reevaluating && targetA && targetB && targetA.digest !== targetB.digest;
  const cve = useMemo(
    () => (reevaluating ? compareCveReassessment(a, b) : compareVulnerabilities(a, b)),
    [a, b, reevaluating],
  );
  const inventory = useMemo(() => compareInventories(a, b), [a, b]);
  const releaseDecision = useMemo(
    () => evaluateReleaseDecision([a, b], cve, reevaluating),
    [a, b, cve, reevaluating],
  );
  const reports = {
    A: `${listPath}/${encodeURIComponent(a.status.scanId)}`,
    B: `${listPath}/${encodeURIComponent(b.status.scanId)}`,
  };
  const offerReassessment = !reevaluating && !cve.delta && canReassessCve(a, b);
  const categories = (
    <div className="scan-compare__columns">
      <CveDelta result={cve} reassessment={reassessment} offerReassessment={offerReassessment} />
      <SbomDelta result={inventory} />
    </div>
  );

  return (
    <>
      {releaseDecision ? (
        <ScanReleaseSummary
          decision={releaseDecision}
          snapshots={[a, b]}
          inventory={inventory}
          reports={reports}
        />
      ) : null}
      <section className="scan-compare__builds" aria-labelledby="compare-builds">
        <header className="scan-compare__builds-heading">
          <h2 id="compare-builds">Сборки A → B</h2>
          {actions}
        </header>
        <div className="scan-compare__columns">
          <ScanPassport side="A" snapshot={a} listPath={listPath} selector={selectors[0]} />
          <ScanPassport side="B" snapshot={b} listPath={listPath} selector={selectors[1]} />
        </div>
      </section>
      {followup}
      {canSwitchMode ? (
        <div className="scan-compare-mode">
          <div className="scan-compare-mode__controls" role="group" aria-label="Режим сравнения">
            <button
              type="button"
              aria-controls={outputId}
              aria-pressed={mode === 'categories'}
              onClick={() => setMode('categories')}
            >
              По категориям
            </button>
            <button
              type="button"
              aria-controls={outputId}
              aria-pressed={mode === 'packages'}
              onClick={() => setMode('packages')}
            >
              По пакетам
            </button>
          </div>
          <div id={outputId}>
            {mode === 'packages' ? (
              <ScanPackageComparison cve={cve} inventory={inventory} reports={reports} />
            ) : (
              categories
            )}
          </div>
        </div>
      ) : (
        categories
      )}
      {supplement}
    </>
  );
}
