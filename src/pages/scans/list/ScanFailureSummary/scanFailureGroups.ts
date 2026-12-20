import { scanReasonLabel } from '@/features/scans/scanProgressPresentation';
import { presentImageFailure } from '@/shared/api/scans/imageFailure';
import type { ScanStatus, ScanSummary } from '@/shared/api/scans/scanTransport';

type Cause = { key: string; title: string; stage: string | null };
type CheckResult = NonNullable<
  NonNullable<ScanStatus['perCheck']>[keyof NonNullable<ScanStatus['perCheck']>]
>;

const unknownCause: Cause = { key: 'unknown', title: 'Причина не указана', stage: null };
const readFailure: Cause = { key: 'read-error', title: 'Не удалось прочитать статус проверки', stage: null };

function checkCause(result: CheckResult): Cause {
  const detail = result.failureDetail;

  if (result.outcome === 'failed' && detail) {
    const { title, stageLabel } = presentImageFailure(detail);

    return { key: `detail:${detail.reason}:${detail.stage}`, title, stage: stageLabel };
  }

  for (const code of [result.reason, result.errorCode]) {
    if (!code) {
      continue;
    }

    const title = scanReasonLabel(code);

    // The label helper returns the input unchanged for unrecognized codes.
    if (title !== code) {
      return { key: `code:${code}`, title, stage: null };
    }
  }

  return unknownCause;
}

export function groupScanFailures(
  entries: readonly { scan: ScanSummary; status: ScanStatus | null }[],
): (Cause & { scans: ScanSummary[] })[] {
  const groups = new Map<string, Cause & { scans: Map<string, ScanSummary> }>();
  function add(cause: Cause, scan: ScanSummary) {
    let group = groups.get(cause.key);

    if (!group) {
      group = { ...cause, scans: new Map() };
      groups.set(cause.key, group);
    }

    if (!group.scans.has(scan.scanId)) {
      group.scans.set(scan.scanId, scan);
    }
  }

  for (const { scan, status } of entries) {
    if (status === null) {
      add(readFailure, scan);
      continue;
    }

    if (status.state !== 'failed' && status.state !== 'partial') {
      continue;
    }

    let hasNonCheckedResult = false;
    for (const result of Object.values(status.perCheck ?? {})) {
      if (!result || result.outcome === 'checked') {
        continue;
      }

      add(checkCause(result), scan);
      hasNonCheckedResult = true;
    }

    if (!hasNonCheckedResult) {
      add(unknownCause, scan);
    }
  }

  return Array.from(groups.values(), ({ scans, ...cause }) => ({
    ...cause,
    scans: [...scans.values()],
  })).sort(
    (a, b) =>
      b.scans.length - a.scans.length || a.title.localeCompare(b.title, 'ru') || a.key.localeCompare(b.key),
  );
}
