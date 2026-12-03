import { useId } from 'react';
import { isCveId } from '@/shared/api/scans/publicVulnerabilityIdentifiers';
import {
  compareInventories,
  compareVulnerabilities,
  type ScanSnapshot,
  type VulnRow,
} from '@/features/scans/comparison/analysis';
import type { SbomRow } from '@/features/saved-report';
import './scan-finding-followup.css';

type EvidenceProps = { a: ScanSnapshot; b: ScanSnapshot; finding: VulnRow };

function CveEvidence({ a, b, finding }: EvidenceProps) {
  const { delta, reason } = compareVulnerabilities(a, b);
  const matchesFinding = (row: VulnRow) =>
    row.cveId === finding.cveId &&
    row.ecosystem === finding.ecosystem &&
    row.packageName === finding.packageName;
  const matchesBefore = ({ before }: { before: VulnRow }) => matchesFinding(before);
  const paired = delta?.changed.find(matchesBefore) ?? delta?.unchanged.find(matchesBefore);
  const notDetected = delta?.removed.some(({ row }) => matchesFinding(row));
  const ambiguous = delta?.ambiguous.some(({ before }) => before.some(matchesFinding));

  return (
    <section className="scan-compare__delta">
      <h3>Результат проверки CVE</h3>
      <dl className="scan-finding-followup__versions">
        <div>
          <dt>A: установленная версия по отчёту CVE</dt>
          <dd>
            <code>{finding.installedVersion}</code>
          </dd>
        </div>
        {paired ? (
          <div>
            <dt>B: установленная версия по отчёту CVE</dt>
            <dd>
              <code>{paired.after.installedVersion}</code>
            </dd>
          </div>
        ) : null}
      </dl>
      {reason ? (
        <p>
          <strong>Несопоставимо.</strong> {reason}
        </p>
      ) : ambiguous ? (
        <p>
          <strong>Неоднозначно.</strong> Несколько записей этой CVE для пакета; находку нельзя однозначно
          сопоставить.
        </p>
      ) : paired ? (
        <p>
          <strong>Сохранилось:</strong> CVE обнаружена у этого пакета в B.
        </p>
      ) : notDetected ? (
        <p>
          <strong>Не обнаружено в B при сопоставимой проверке.</strong> Это не подтверждает устранение
          уязвимости.
        </p>
      ) : (
        <p>Не удалось сопоставить выбранную находку.</p>
      )}
    </section>
  );
}

function SbomEvidence({ a, b, finding }: EvidenceProps) {
  const { delta, reason } = compareInventories(a, b);
  const matchesPackage = (row: SbomRow) =>
    row.ecosystem === finding.ecosystem && row.name === finding.packageName;
  const matchesBefore = ({ before }: { before: SbomRow }) => matchesPackage(before);
  const ambiguous = delta?.ambiguous.some(
    ({ before, after }) => before.some(matchesPackage) || after.some(matchesPackage),
  );
  const paired = delta?.changed.find(matchesBefore) ?? delta?.unchanged.find(matchesBefore);
  const before = paired?.before ?? delta?.removed.find(({ row }) => matchesPackage(row))?.row;
  const after = paired?.after ?? delta?.added.find(({ row }) => matchesPackage(row))?.row;

  return (
    <section className="scan-compare__delta">
      <h3>Состав пакетов (SBOM)</h3>
      {!delta ? (
        <p>
          <strong>Несопоставимо.</strong> {reason}
        </p>
      ) : ambiguous ? (
        <p>
          <strong>Неоднозначно.</strong> В SBOM есть несколько записей этого пакета; сопоставить версии
          нельзя.
        </p>
      ) : (
        <dl className="scan-finding-followup__versions">
          <div>
            <dt>A: версия по SBOM</dt>
            <dd>{before ? <code>{before.version}</code> : 'Пакет не найден в проверенном SBOM.'}</dd>
          </div>
          <div>
            <dt>B: версия по SBOM</dt>
            <dd>{after ? <code>{after.version}</code> : 'Пакет не найден в проверенном SBOM.'}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}

export function ScanFindingFollowup({
  a,
  b,
  findingId,
}: {
  a: ScanSnapshot;
  b: ScanSnapshot;
  findingId: string;
}) {
  const headingId = useId();
  const matches =
    findingId && !a.invalidReports.includes('vuln')
      ? a.vuln?.rows.filter((row) => row.findingId === findingId)
      : undefined;
  const finding = matches?.length === 1 ? matches[0] : undefined;
  if (!finding || !isCveId(finding.cveId)) {
    return (
      <section aria-labelledby={headingId} className="scan-compare__delta">
        <h2 id={headingId}>Сравнение выбранной находки</h2>
        <p>Сравнение находки недоступно.</p>
      </section>
    );
  }

  return (
    <section aria-labelledby={headingId} className="scan-compare__builds scan-finding-followup">
      <header>
        <h2 id={headingId}>Сравнение выбранной находки</h2>
        <p>
          <code>{finding.cveId}</code> — {finding.ecosystem} / {finding.packageName}
        </p>
      </header>
      <div className="scan-compare__columns">
        <CveEvidence a={a} b={b} finding={finding} />
        <SbomEvidence a={a} b={b} finding={finding} />
      </div>
    </section>
  );
}
