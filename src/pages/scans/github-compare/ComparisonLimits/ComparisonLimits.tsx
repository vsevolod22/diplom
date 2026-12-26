import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { ScanInfoDialog } from '@/shared/ui/dialogs/ScanInfoDialog';
import { commonDatabaseDate, opaqueFileReference } from '../githubComparison';

const staticCheckLabels = [
  ['configuration', 'конфигурация'],
  ['secrets', 'возможные секреты'],
] as const;
const checkLabels = [
  ['dependencies', 'зависимости'],
  ['vulnerabilities', 'уязвимости'],
  ...staticCheckLabels,
] as const;
const limitedOutcomes = [
  ['partial', 'проверено частично'],
  ['failed', 'не проверено из-за ошибки'],
  ['unsupported', 'не поддерживается'],
] as const;

function reportLimitations(report: GitHubSourceReport) {
  const reasons: string[] = [];

  if (report.omittedFiles > 0) {
    reasons.push(`пропущено файлов: ${report.omittedFiles} из ${report.trackedFiles}`);
  }

  for (const [outcome, reason] of limitedOutcomes) {
    const checks = checkLabels
      .filter(([check]) => report[check].outcome === outcome)
      .map(([, label]) => label);

    if (checks.length > 0) {
      reasons.push(`${reason} (${checks.join(', ')})`);
    }
  }

  if (report.dependencies.outcome === 'checked' && report.dependencies.lockfiles.length === 0) {
    reasons.push('нет lock-файлов');
  }

  for (const [check, label] of staticCheckLabels) {
    const missingReferences = report[check].findings.filter(
      ({ path }) => opaqueFileReference(path) === null,
    ).length;

    if (missingReferences > 0) {
      reasons.push(`${label} — находок без ID файла: ${missingReferences}`);
    }
  }

  return reasons;
}

export function ComparisonLimits({
  baseline,
  candidate,
  vulnerabilitiesLimited,
  staticLimited,
}: {
  baseline: GitHubSourceReport;
  candidate: GitHubSourceReport;
  vulnerabilitiesLimited: boolean;
  staticLimited: boolean;
}) {
  const [open, setOpen] = useState(false);
  const baselineReasons = reportLimitations(baseline);
  const candidateReasons = reportLimitations(candidate);
  const baselineDb = baseline.vulnerabilities.dbUpdatedAt;
  const candidateDb = candidate.vulnerabilities.dbUpdatedAt;
  const differentDatabaseDates =
    baselineDb !== null && candidateDb !== null && !commonDatabaseDate(baseline, candidate);

  useEffect(() => {
    const id = toast.warning('У сравнения есть ограничения.', {
      closeButton: true,
      action: { label: 'Подробнее', onClick: () => setOpen(true) },
    });

    return () => {
      toast.dismiss(id);
    };
  }, []);

  return (
    <div className="github-compare__limits">
      <ScanInfoDialog
        title="Ограничения сравнения"
        description="Что можно подтвердить по этим отчётам?"
        open={open}
        onOpenChange={setOpen}
      >
        {vulnerabilitiesLimited ? <p>Подтвердить исправления уязвимостей нельзя.</p> : null}
        {differentDatabaseDates ? (
          <p>Даты обновления базы уязвимостей различаются. Это может повлиять на список находок.</p>
        ) : null}
        {staticLimited ? (
          <p>
            По неполной проверке конфигурации или секретов нельзя судить о появлении или исчезновении находок.
          </p>
        ) : null}
        <ul className="mt-3 list-disc space-y-2 ps-5">
          {baselineReasons.length > 0 ? (
            <li>
              <strong>Исходный отчёт:</strong> {baselineReasons.join('; ')}.
            </li>
          ) : null}
          {candidateReasons.length > 0 ? (
            <li>
              <strong>Второй отчёт:</strong> {candidateReasons.join('; ')}.
            </li>
          ) : null}
          {differentDatabaseDates ? (
            <li>
              Разные даты обновления базы уязвимостей: исходный отчёт —{' '}
              <time dateTime={baselineDb}>{baselineDb}</time>; второй —{' '}
              <time dateTime={candidateDb}>{candidateDb}</time>.
            </li>
          ) : null}
        </ul>
      </ScanInfoDialog>
    </div>
  );
}
