import { vulnerabilityReportAccessLost } from '@/features/saved-report';
import type {
  AnalystReview,
  AnalystReviewTarget,
  AnalystReviewTransport,
} from '@/shared/api/scans/analystReview';

export type ReviewScope = AnalystReviewTarget & { transport: AnalystReviewTransport };

type Phase =
  | 'idle'
  | 'reading'
  | 'ready'
  | 'saving'
  | 'saved'
  | 'conflict'
  | 'limit'
  | 'access-lost'
  | 'disabled'
  | 'mismatch'
  | 'read-error'
  | 'save-unconfirmed';

export type View = {
  phase: Phase;
  review: AnalystReview | null;
  serverAtReceipt: number;
  receivedAt: number;
  capped: boolean;
};

export const initialView: View = {
  phase: 'idle',
  review: null,
  serverAtReceipt: 0,
  receivedAt: 0,
  capped: false,
};
export const MAX_REVISION = 20;

function matchesTarget(target: AnalystReview['target'], expected: AnalystReviewTarget) {
  return (
    target.scanId === expected.scanId &&
    target.findingId === expected.findingId &&
    target.digest === expected.digest &&
    target.platform === expected.platform &&
    target.checkedAt === expected.checkedAt &&
    target.snapshotKey === expected.snapshotKey
  );
}

export function acceptsReview(
  next: AnalystReview,
  scope: AnalystReviewTarget,
  previous: AnalystReview | null,
  expectedRevision?: number,
) {
  if (!matchesTarget(next.target, scope) || (previous && next.revision < previous.revision)) {
    return false;
  }

  return expectedRevision === undefined || next.revision === expectedRevision + 1;
}

export function failurePhase(error: unknown, writing: boolean): Phase {
  if (vulnerabilityReportAccessLost(error)) {
    return 'access-lost';
  }

  if (typeof error === 'object' && error !== null) {
    const status = 'status' in error ? error.status : 'httpStatus' in error ? error.httpStatus : undefined;

    if (status === 401 || status === 403 || status === 404) {
      return 'access-lost';
    }

    if (status === 503) {
      return 'disabled';
    }

    if (status === 409) {
      return 'code' in error && error.code === 'ANALYST_REVIEW_LIMIT' ? 'limit' : 'conflict';
    }
  }

  return writing ? 'save-unconfirmed' : 'read-error';
}
