import type { LiveContext } from '@/features/scans/liveScanContext';
import type { GitHubScanTransport, GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';

export type LunaAnalysisProps = {
  scanId: string;
  report: GitHubSourceReport;
  scope: LiveContext['scope'];
  transport: GitHubScanTransport;
  onShowFinding?: (index: number, check?: 'secrets' | 'configuration') => void;
  onDiscussFinding?: (opener: HTMLButtonElement, question: string) => void;
};

export type SendFailure = { message: string; allowRetryAfterStatus: boolean; unknown: boolean };

export type LunaRequest = Pick<LunaAnalysisProps, 'scanId' | 'scope' | 'transport'> & {
  reportKey: string;
};
