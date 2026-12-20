import { useCallback, useMemo, useSyncExternalStore, type Ref } from 'react';
import { scanSessionKey, subscribeScanSession } from '@/shared/api/auth/scanSession';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import type { SummarySource } from '@/shared/api/scans/llmSummaryClient';
import {
  GITHUB_SCANS_PATH,
  type GitHubScan,
  type GitHubSourceReport,
} from '@/shared/api/scans/githubScanTransport';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { ScanChatWidget, type ScanChatWidgetControl } from '@/features/report-chat';

type Props = { scan: GitHubScan; report: GitHubSourceReport; controlRef?: Ref<ScanChatWidgetControl> };

function sourceStatus(scan: GitHubScan, report: GitHubSourceReport): ScanStatus {
  return {
    scanId: scan.scanId,
    state: scan.state,
    digest: `sha256:${report.archiveSha256}`,
    platform: 'source',
    checks: ['vuln', 'secret', 'config'],
  } as ScanStatus;
}

function sourceFindings(report: GitHubSourceReport, signal: AbortSignal): SummarySource[] {
  if (signal.aborted) {
    throw new DOMException('Отчёт изменился', 'AbortError');
  }

  const sources: SummarySource[] = [];
  report.vulnerabilities.findings.forEach((finding, index) => {
    sources.push({
      findingId: `advisory-${index + 1}`,
      check: 'vuln',
      label: `${finding.id} · ${finding.packageName}@${finding.installedVersion} · ${finding.severity}`,
    });
  });
  report.secrets.findings.forEach((finding, index) => {
    sources.push({
      findingId: `secret-${index + 1}`,
      check: 'secret',
      label: `${finding.ruleId} · строка ${finding.line ?? 'не указана'}`,
    });
  });
  report.configuration.findings.forEach((finding, index) => {
    sources.push({
      findingId: `config-${index + 1}`,
      check: 'config',
      label: `${finding.ruleId} · строка ${finding.line ?? 'не указана'}`,
    });
  });

  return sources;
}

export function GitHubReportChat({ scan, report, controlRef }: Props) {
  const session = useSyncExternalStore(subscribeScanSession, scanSessionKey, scanSessionKey);
  const sessionState = useMemo(
    () => JSON.parse(session) as { subject: string | null; generation: number },
    [session],
  );
  const client = useMemo(() => createChatClient(sessionState, fetch, GITHUB_SCANS_PATH), [sessionState]);
  const status = useMemo(() => sourceStatus(scan, report), [scan, report]);
  const loadSources = useCallback(
    (signal: AbortSignal) => Promise.resolve(sourceFindings(report, signal)),
    [report],
  );

  return (
    <ScanChatWidget
      key={JSON.stringify([session, scan.scanId, report.archiveSha256, report.checkedAt])}
      controlRef={controlRef}
      draftScope={report.checkedAt}
      status={status}
      client={client}
      loadSources={loadSources}
      inlineLauncher
      lazy
    />
  );
}
