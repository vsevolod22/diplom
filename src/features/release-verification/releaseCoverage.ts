import { isSavedScan, pinnedTarget } from '@/features/saved-report';
import { coverageLabel } from '@/features/scans/report/outcomeLabel';
import { scanCheckSnapshot, scanReasonLabel } from '@/features/scans/scanProgressPresentation';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus, ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import { parseReleaseImages } from './images';
import type { CoverageCheck, ReleaseService } from './releaseCoverageManifest';

export type CoverageTransport = Pick<ScanTransport, 'get'>;
export const REPORTS_PER_TARGET = 3;
const CONCURRENCY = 3;
type Source = Pick<ScanSummary, 'scanId' | 'state' | 'platform' | 'digest' | 'targetLabel'>;
type Candidates = { exact: Source[]; total: number; active: boolean; otherPlatform?: string };

// A service name labels an expectation; it is not part of the scan's identity.
export function planReleaseCoverage(rows: readonly ReleaseService[], scans: readonly ScanSummary[]) {
  const targets = new Map<string, Map<string, Candidates>>();
  for (const { image, platform } of rows) {
    const platforms = targets.get(image) ?? new Map<string, Candidates>();
    platforms.set(platform, { exact: [], total: 0, active: false });
    targets.set(image, platforms);
  }
  for (const { scanId, state, targetLabel, digest, platform } of scans) {
    const platforms = targets.get(targetLabel);

    if (
      !platforms ||
      !platform ||
      !digest ||
      !targetLabel.endsWith(`@${digest}`) ||
      !/^[\w-]{1,128}$/.test(scanId)
    ) {
      continue;
    }

    const source = { scanId, state, targetLabel, digest, platform };

    if (!isSavedScan(source)) {
      const target = platforms.get(platform);

      if (target) {
        target.active = true;
      }

      continue;
    }

    const parsed = parseReleaseImages(`${targetLabel} ${platform}`);

    if (
      parsed.kind !== 'lines' ||
      parsed.lines.length !== 1 ||
      parsed.lines[0].kind !== 'valid' ||
      parsed.lines[0].platform !== platform
    ) {
      continue;
    }

    for (const [requested, target] of platforms) {
      if (platform !== requested) {
        target.otherPlatform ??= platform;
      } else {
        target.total++;

        if (target.exact.length < REPORTS_PER_TARGET) {
          target.exact.push(source);
        }
      }
    }
  }

  return rows.map((row) => ({ row, candidates: targets.get(row.image)!.get(row.platform)! }));
}

type Plan = ReturnType<typeof planReleaseCoverage>;
type Evidence = {
  kind: 'covered' | 'not-requested' | 'unknown';
  note?: string;
  source?: Source;
};

function checkEvidence(status: ScanStatus, check: CoverageCheck): Omit<Evidence, 'source'> {
  const sub = check === 'vuln-os' ? 'os' : check === 'vuln-node' ? 'node' : null;
  const snapshot = scanCheckSnapshot(status);
  const entry = snapshot.entries.find((item) => item.check === (sub ? 'vuln' : check));

  if (!entry && snapshot.requested.length) {
    return { kind: 'not-requested' };
  }

  const result = entry?.result;

  if (!result) {
    return { kind: 'unknown', note: 'Нет сохранённого исхода проверки.' };
  }

  const part = sub ? result[sub] : undefined;

  if (part?.outcome === 'unsupported') {
    return { kind: 'unknown', note: scanReasonLabel(part.reason) };
  }

  if (result.outcome !== 'checked') {
    const reason = result.reason ?? result.errorCode;

    return { kind: 'unknown', note: reason ? scanReasonLabel(reason) : coverageLabel(result) };
  }

  if (sub && part?.outcome !== 'checked') {
    return { kind: 'unknown', note: 'В отчёте не подтверждён отдельный исход для этой группы пакетов.' };
  }

  return { kind: 'covered' };
}

export async function readReleaseCoverage(plan: Plan, transport: CoverageTransport, signal: AbortSignal) {
  const sources = [
    ...new Map(
      plan.flatMap(({ candidates }) => candidates.exact.map((s) => [s.scanId, s] as const)),
    ).values(),
  ];
  const statuses = new Map<string, ScanStatus>();
  for (let i = 0; i < sources.length; i += CONCURRENCY) {
    signal.throwIfAborted();
    await Promise.all(
      sources.slice(i, i + CONCURRENCY).map(async (source) => {
        try {
          const status = await transport.get(source.scanId, signal);

          if (signal.aborted) {
            return;
          }

          const target = pinnedTarget(status);

          if (
            status.scanId === source.scanId &&
            status.state === source.state &&
            target?.image === source.targetLabel &&
            target.platform === source.platform &&
            target.digest === source.digest
          ) {
            statuses.set(source.scanId, status);
          }
        } catch (error) {
          if (error instanceof ScanAccessError) {
            throw error;
          }
          // Missing, unreadable and malformed statuses cannot establish a gap or supply a report link.
        }
      }),
    );
  }
  signal.throwIfAborted();

  return statuses;
}

function assess(
  candidates: Candidates,
  statuses: ReadonlyMap<string, ScanStatus>,
  check: CoverageCheck,
  complete: boolean,
): Evidence {
  const { exact, total, active, otherPlatform } = candidates;
  let unknown: Evidence | undefined;
  let unrequested: Source | undefined;
  for (const source of exact) {
    const status = statuses.get(source.scanId);

    if (!status) {
      unknown ??= { kind: 'unknown', note: 'Не удалось прочитать или подтвердить точный отчёт.' };
      continue;
    }

    const evidence = checkEvidence(status, check);

    if (evidence.kind === 'covered') {
      return { ...evidence, source };
    }

    if (evidence.kind === 'not-requested') {
      unrequested ??= source;
    } else if (!unknown?.source) {
      unknown = { ...evidence, source };
    }
  }

  // Positive evidence survives partial history. A negative claim needs every exact candidate.
  if (unknown) {
    return unknown;
  }

  if (total > exact.length) {
    return { kind: 'unknown', note: `Достигнут лимит: взято ${exact.length} из ${total} точных отчётов.` };
  }

  if (active) {
    return { kind: 'unknown', note: 'Точный запуск ещё не завершён.' };
  }

  if (unrequested) {
    return complete
      ? { kind: 'not-requested', note: 'Ни в одном точном сохранённом отчёте.', source: unrequested }
      : {
          kind: 'unknown',
          note: 'В прочитанных отчётах проверка не запрашивалась.',
          source: unrequested,
        };
  }

  return {
    kind: 'unknown',
    note: otherPlatform
      ? `Отчёт для другой платформы: ${otherPlatform}.`
      : complete
        ? 'В полной истории нет точного отчёта.'
        : 'На загруженных страницах нет точного отчёта.',
  };
}

export function releaseCoverageResults(
  plan: Plan,
  statuses: ReadonlyMap<string, ScanStatus>,
  complete: boolean,
) {
  return plan.map(({ row, candidates }) => ({
    ...row,
    checks: row.checks.map((check) => ({ check, ...assess(candidates, statuses, check, complete) })),
  }));
}

export function coveragePlanKey(plan: Plan) {
  // Unrelated active-row polling must not invalidate a service's submitted history.
  return JSON.stringify(plan.map(({ candidates }) => candidates));
}
