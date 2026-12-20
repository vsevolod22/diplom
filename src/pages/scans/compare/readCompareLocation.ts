import { isComparableDemoReport } from '@/shared/api/scans/fullReportFixture';
import { isComparisonFindingId } from '@/shared/api/scans/scanTransport';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function readCompareLocation(params: URLSearchParams, demo: boolean) {
  const parseId = (key: 'a' | 'b') => {
    const values = params.getAll(key);
    const id = values[0] ?? '';

    return values.length === 1 && (demo ? isComparableDemoReport(id) : uuid.test(id)) ? id : '';
  };
  const committed = { a: parseId('a'), b: parseId('b') };
  const findings = params.getAll('finding');
  const findingId =
    committed.a && findings.length === 1 && isComparisonFindingId(findings[0]) ? findings[0] : undefined;
  const modes = params.getAll('mode');
  const reassessment = modes.length === 1 && modes[0] === 'db';
  const valid = !!(committed.a && committed.b);
  const awaitingFollowup = Boolean(findingId && !params.has('b') && !reassessment);
  const invalidLink =
    !valid &&
    !awaitingFollowup &&
    (params.has('a') || params.has('b') || params.has('finding') || params.has('mode'));

  return { committed, findingId, reassessment, valid, awaitingFollowup, invalidLink };
}
