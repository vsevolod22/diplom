import { vulnerabilityIdentifierKind, identifierLabel } from './publicVulnerabilityIdentifiers';
import { publicSafeFinding, type LlmFinding } from './llmFindingContract';
import type {
  ScanResults,
  ScanStatus,
  ScanTransport,
  ScanVuln,
  ScanFinding,
  VulnFinding,
} from './scanTransport';
import type { SummaryReply } from './llmSummaryContract';
import { SummaryError } from './llmSummaryErrors';

export type SummarySource = {
  findingId: string;
  check: 'secret' | 'vuln' | 'config';
  label: string;
  packageName?: string;
  installedVersion?: string;
  finding?: LlmFinding;
};

const MAX_SOURCES = 1000;
const MAX_PAGES = 21;
type SourceCheck = 'secret' | 'vuln';
type SourcePage = ScanResults | ScanVuln;
type IdentifierTotals = { cve: number; debianTemp: number; debianDla: number };

function expectedFindings(page: SourcePage, previous: number | undefined) {
  const count =
    'outcome' in page
      ? page.outcome === 'checked'
        ? page.findingCount
        : null
      : page.coverage.find((item) => item.check === 'Secrets' && item.status === 'checked')?.findingCount;

  if (count == null || count > MAX_SOURCES || (previous !== undefined && previous !== count)) {
    throw new SummaryError('INVALID');
  }

  return count;
}

function assertSourceBinding(check: SourceCheck, page: SourcePage, status: ScanStatus) {
  if (
    check === 'vuln' &&
    'outcome' in page &&
    page.outcome === 'checked' &&
    (page.profile !== status.profile ||
      page.identifierCounts?.cve !== status.identifierCounts?.cve ||
      page.identifierCounts?.debianTemp !== status.identifierCounts?.debianTemp ||
      (page.identifierCounts?.debianDla ?? 0) !== (status.identifierCounts?.debianDla ?? 0))
  ) {
    throw new SummaryError('STALE');
  }

  if ('image' in page && (!page.image.endsWith(`@${status.digest}`) || page.platform !== status.platform)) {
    throw new SummaryError('STALE');
  }
}

function findingSource(
  finding: ScanFinding | VulnFinding,
  check: SourceCheck,
  totals: IdentifierTotals,
): SummarySource {
  if (!('cveId' in finding)) {
    return { findingId: finding.findingId, check, label: `${finding.ruleId} · Secrets` };
  }

  const kind = vulnerabilityIdentifierKind(finding.cveId);

  if (kind === 'cve') {
    totals.cve++;
  } else if (kind === 'debian-temp') {
    totals.debianTemp++;
  } else if (kind === 'debian-dla') {
    totals.debianDla++;
  }

  return {
    findingId: finding.findingId,
    check,
    label: `${finding.cveId}${kind === 'cve' ? '' : ` · ${identifierLabel(finding.cveId)}`} · ${finding.severity}`,
    packageName: finding.packageName,
    installedVersion: finding.installedVersion,
  };
}

/** Read all checked finding pages independently of the visible tab and pager. */
export async function collectSummarySources(
  transport: ScanTransport,
  status: ScanStatus,
  signal: AbortSignal,
): Promise<SummarySource[]> {
  const sources: SummarySource[] = [];
  const ids = new Set<string>();
  const add = (source: SummarySource) => {
    if (signal.aborted || ids.has(source.findingId) || sources.length >= MAX_SOURCES) {
      throw new SummaryError('INVALID');
    }

    ids.add(source.findingId);
    sources.push(source);
  };
  for (const finding of status.config?.findings ?? []) {
    add({ findingId: finding.findingId, check: 'config', label: `${finding.ruleId} · ${finding.severity}` });
  }
  for (const check of ['secret', 'vuln'] as const) {
    if (status.perCheck?.[check]?.outcome !== 'checked') {
      continue;
    }

    let cursor: string | undefined;
    let total = 0;
    let expected: number | undefined;
    const totals = { cve: 0, debianTemp: 0, debianDla: 0 };
    for (let index = 0; index < MAX_PAGES; index++) {
      const page =
        check === 'secret'
          ? await transport.results(status.scanId, cursor, signal)
          : await transport.vuln(status.scanId, cursor, signal);

      if (signal.aborted) {
        throw new SummaryError('ABORTED');
      }

      expected = expectedFindings(page, expected);
      assertSourceBinding(check, page, status);

      for (const finding of page.findings) {
        add(findingSource(finding, check, totals));
      }
      total += page.findings.length;

      if (page.nextCursor === null) {
        if (
          total !== expected ||
          status.perCheck?.[check]?.findingCount !== expected ||
          (check === 'vuln' &&
            status.identifierCounts &&
            (totals.cve !== status.identifierCounts.cve ||
              totals.debianTemp !== status.identifierCounts.debianTemp ||
              totals.debianDla !== (status.identifierCounts.debianDla ?? 0)))
        ) {
          throw new SummaryError('INVALID');
        }

        break;
      }

      if (!page.findings.length || page.nextCursor !== String(total) || index === MAX_PAGES - 1) {
        throw new SummaryError('INVALID');
      }

      cursor = page.nextCursor;
    }
  }

  return sources;
}

export function verifiedSummarySources(reply: SummaryReply, sources: SummarySource[]) {
  const byId = new Map(sources.map((source) => [source.findingId, source]));
  const facts = new Map(reply.scannerFacts.map((fact) => [fact.findingId, fact]));

  if (facts.size !== reply.scannerFacts.length) {
    throw new SummaryError('INVALID');
  }

  const cited = new Set(reply.hypotheses.flatMap((hypothesis) => hypothesis.citations));
  for (const id of cited) {
    const source = byId.get(id);

    if (!source || facts.get(id)?.check !== source.check) {
      throw new SummaryError('INVALID');
    }
  }

  return sources
    .filter((source) => cited.has(source.findingId))
    .map((source) => {
      // Keep legacy three-field facts usable; retain full validated server facts for citation cards.
      const finding = publicSafeFinding.safeParse(facts.get(source.findingId));

      return finding.success ? { ...source, finding: finding.data } : source;
    });
}
