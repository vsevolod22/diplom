import { ReportViewContractError } from '@/shared/api/scans/reportView';
import { ReportIdentityError, type PageDescription } from '../paginationContract';

export class ReportReplayError extends ReportIdentityError {}

type Entry = {
  cursor: string | undefined;
  start: number;
  rowIds: string[];
  rowFingerprint: string;
  nextCursor: string | null;
};
export type Snapshot<T> = {
  data: T;
  description: PageDescription;
  index: number;
  start: number;
  entries: Entry[];
};
export type Attempt = { cursor: string | undefined; index: number; start: number };

function validatePageIdentity(
  description: PageDescription,
  target: Attempt,
  previous: Snapshot<unknown> | null,
) {
  if (description.offset !== undefined && description.offset !== target.start) {
    throw new ReportViewContractError();
  }

  if (
    previous &&
    (description.identity !== previous.description.identity ||
      description.total !== previous.description.total ||
      !description.checked)
  ) {
    throw new ReportIdentityError();
  }

  const visited = previous?.entries[target.index];

  if (
    visited &&
    (visited.cursor !== target.cursor ||
      visited.start !== target.start ||
      visited.nextCursor !== description.nextCursor ||
      JSON.stringify(visited.rowIds) !== JSON.stringify(description.rowIds))
  ) {
    throw new ReportIdentityError();
  }

  if (visited && visited.rowFingerprint !== description.rowFingerprint) {
    throw new ReportReplayError();
  }
}

export function buildReportPageSnapshot<T>(
  data: T,
  description: PageDescription,
  target: Attempt,
  previous: Snapshot<T> | null,
  numberedPageSize: number | undefined,
): Snapshot<T> {
  validatePageIdentity(description, target, previous);

  // Back changes the displayed index, not the fingerprints of visited forward pages.
  const entries = previous?.entries.slice() ?? [];
  const earlierEntries = entries.slice(0, target.index);
  const ids = new Set(description.rowIds);
  const checkedEntries = numberedPageSize
    ? entries.filter((_, index) => index !== target.index)
    : earlierEntries;
  const earlierIds = new Set(checkedEntries.flatMap((entry) => entry.rowIds));
  const end = target.start + description.rowIds.length;
  const inconsistentTotal =
    description.checked &&
    description.total !== null &&
    (description.nextCursor === null ? end !== description.total : end >= description.total);

  if (
    ids.size !== description.rowIds.length ||
    description.rowIds.some((id) => earlierIds.has(id)) ||
    (description.nextCursor !== null &&
      (description.rowIds.length === 0 ||
        description.nextCursor === target.cursor ||
        earlierEntries.some((entry) => entry.cursor === description.nextCursor))) ||
    inconsistentTotal
  ) {
    if (description.offset !== undefined) {
      throw new ReportViewContractError();
    }

    throw new Error('Invalid pagination');
  }

  entries[target.index] = {
    cursor: target.cursor,
    start: target.start,
    rowIds: description.rowIds,
    rowFingerprint: description.rowFingerprint,
    nextCursor: description.nextCursor,
  };

  return { data, description, index: target.index, start: target.start, entries };
}
