import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AnalystReview, AnalystReviewCommand, AnalystReviewTarget } from './analystReview';
import { fixtureScanTransport, unavailableScanTransport } from './fixtureScanTransport';
import {
  createAuthorizedScanTransport,
  ScanAccessError,
  ScanHttpError,
  ScanNotFoundError,
} from './httpScanTransport';

const scanId = '00000000-0000-4000-8000-000000000001';
const findingId = `vuln-${'a'.repeat(64)}`;
const path = `/api/v1/browser/scans/${scanId}/vuln/${findingId}/review`;
const target: AnalystReviewTarget = {
  scanId,
  findingId,
  digest: `sha256:${'b'.repeat(64)}`,
  platform: 'linux/amd64',
  checkedAt: '2026-12-01T10:00:00.000Z',
  snapshotKey: 'c'.repeat(64),
};
const checkedAt = Date.parse(target.checkedAt);
const command: AnalystReviewCommand = {
  snapshotKey: target.snapshotKey,
  expectedRevision: 1,
  decision: 'exception',
  reason: 'Reviewed for this snapshot',
  reviewOn: '2026-12-10',
};
const firstEntry: AnalystReview['history'][number] = {
  revision: 1,
  decision: 'track',
  reason: 'Needs review',
  reviewOn: '2026-12-08',
  recordedAt: checkedAt + 1_000,
};
const latestEntry: AnalystReview['history'][number] = {
  revision: 2,
  decision: command.decision,
  reason: command.reason,
  reviewOn: command.reviewOn,
  recordedAt: checkedAt + 2_000,
};
const unreviewed: AnalystReview = {
  target,
  evaluatedAt: checkedAt,
  revision: 0,
  state: 'unreviewed',
  history: [],
};
const reviewed: AnalystReview = {
  target,
  evaluatedAt: latestEntry.recordedAt,
  revision: 2,
  state: 'current',
  history: [firstEntry, latestEntry],
};

function setup(currentSubject: () => string | null = () => 'alice') {
  const fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetchMock);
  const { analystReview } = createAuthorizedScanTransport({ subject: 'alice', currentSubject });

  if (!analystReview) {
    throw new Error('Review must be available on the authorized transport');
  }

  return { analystReview, fetchMock, signal: new AbortController().signal };
}

afterEach(() => vi.unstubAllGlobals());

describe('browser analyst review transport', () => {
  it('is absent from fixture and unavailable transports', () => {
    expect(fixtureScanTransport.analystReview).toBeUndefined();
    expect(unavailableScanTransport.analystReview).toBeUndefined();
  });

  it('reads the same-origin, no-store route without a body and accepts an empty history', async () => {
    const { analystReview, fetchMock, signal } = setup();
    fetchMock.mockResolvedValueOnce(Response.json(unreviewed));
    await expect(analystReview.read(scanId, findingId, signal)).resolves.toEqual(unreviewed);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(path, {
      method: 'GET',
      headers: undefined,
      body: undefined,
      signal,
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
    });
  });

  it('sends only command fields with Origin and projects only public review fields at every level', async () => {
    const { analystReview, fetchMock, signal } = setup();
    const input = { ...command, owner: 'private' };
    fetchMock.mockResolvedValueOnce(
      Response.json({
        ...reviewed,
        owner: 'private',
        target: { ...target, rawFinding: 'private' },
        history: [firstEntry, { ...latestEntry, actor: 'private' }],
      }),
    );
    await expect(analystReview.save(scanId, findingId, input, signal)).resolves.toEqual(reviewed);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: window.location.origin },
      body: JSON.stringify(command),
      signal,
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
    });
  });

  it('rejects invalid route IDs and malformed commands before fetch', async () => {
    const { analystReview, fetchMock, signal } = setup();
    await expect(analystReview.read('not-a-uuid', findingId, signal)).rejects.toThrow('Недопустимый адрес');
    await expect(analystReview.save(scanId, `${findingId}/extra`, command, signal)).rejects.toThrow(
      'Недопустимый адрес',
    );
    await expect(
      analystReview.save(scanId, findingId, { ...command, reviewOn: '2026-02-29' }, signal),
    ).rejects.toThrow('Недопустимые данные');
    await expect(
      analystReview.save(scanId, findingId, { ...command, expectedRevision: -1 }, signal),
    ).rejects.toThrow('Недопустимые данные');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['different scan', { target: { ...target, scanId: '00000000-0000-4000-8000-000000000002' } }],
    ['different finding', { target: { ...target, findingId: `vuln-${'d'.repeat(64)}` } }],
    ['invalid digest', { target: { ...target, digest: 'sha256:123' } }],
    ['invalid snapshot key', { target: { ...target, snapshotKey: 'z'.repeat(64) } }],
    ['invalid check timestamp', { target: { ...target, checkedAt: '2026-11-31T10:00:00Z' } }],
    ['evaluation before check', { evaluatedAt: checkedAt - 1 }],
    ['non-millisecond evaluation', { evaluatedAt: checkedAt + 0.5 }],
    ['wrong history length', { revision: 3 }],
    ['duplicate history revision', { history: [firstEntry, { ...latestEntry, revision: 1 }] }],
    ['state contradicts history', { state: 'unreviewed' }],
    ['invalid review date', { history: [firstEntry, { ...latestEntry, reviewOn: '2026-12-10T00:00:00Z' }] }],
    ['recorded before check', { history: [{ ...firstEntry, recordedAt: checkedAt - 1 }, latestEntry] }],
    [
      'out-of-order records',
      { history: [firstEntry, { ...latestEntry, recordedAt: firstEntry.recordedAt - 1 }] },
    ],
    [
      'recorded after evaluation',
      { history: [firstEntry, { ...latestEntry, recordedAt: reviewed.evaluatedAt + 1 }] },
    ],
  ])('rejects an inconsistent GET response: %s', async (_label, fields) => {
    const { analystReview, fetchMock, signal } = setup();
    fetchMock.mockResolvedValueOnce(Response.json({ ...reviewed, ...fields }));
    await expect(analystReview.read(scanId, findingId, signal)).rejects.toThrow();
  });

  it.each([{ target: { ...target, snapshotKey: 'd'.repeat(64) } }, { revision: 1, history: [firstEntry] }])(
    'rejects a successful POST that does not confirm the requested snapshot and next revision',
    async (fields) => {
      const { analystReview, fetchMock, signal } = setup();
      fetchMock.mockResolvedValueOnce(Response.json({ ...reviewed, ...fields }));
      await expect(analystReview.save(scanId, findingId, command, signal)).rejects.toThrow(
        'не соответствует снимку',
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ['raw 409', () => new Response('conflict', { status: 409 }), 409, null],
    [
      'coded 503',
      () => Response.json({ errorCode: 'ANALYST_REVIEW_UNAVAILABLE' }, { status: 503 }),
      503,
      'ANALYST_REVIEW_UNAVAILABLE',
    ],
  ])('preserves %s as a ScanHttpError without retrying', async (_label, response, status, code) => {
    const { analystReview, fetchMock, signal } = setup();
    fetchMock.mockResolvedValueOnce(response());
    const outcome = analystReview.save(scanId, findingId, command, signal);
    await expect(outcome).rejects.toBeInstanceOf(ScanHttpError);
    await expect(outcome).rejects.toMatchObject({ status, code });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 404])('preserves standard access/not-found behavior on HTTP %i', async (status) => {
    const { analystReview, fetchMock, signal } = setup();
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));
    const outcome = analystReview.read(scanId, findingId, signal);
    await expect(outcome).rejects.toBeInstanceOf(status === 404 ? ScanNotFoundError : ScanAccessError);

    if (status !== 404) {
      await expect(outcome).rejects.toMatchObject({ status });
    }
  });

  it('does not send a request from a stale session', async () => {
    const { analystReview, fetchMock, signal } = setup(() => null);
    await expect(analystReview.save(scanId, findingId, command, signal)).rejects.toThrow('Сессия изменилась');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['headers', 'body'])('rejects a response if the session changed during %s', async (stage) => {
    let subject = 'alice';
    const { analystReview, fetchMock, signal } = setup(() => subject);
    const response = Response.json(reviewed);
    const json = vi.spyOn(response, 'json').mockImplementation(async () => {
      subject = 'bob';

      return reviewed;
    });
    fetchMock.mockImplementationOnce(async () => {
      if (stage === 'headers') {
        subject = 'bob';
      }

      return response;
    });
    await expect(analystReview.save(scanId, findingId, command, signal)).rejects.toThrow('Сессия изменилась');
    expect(json).toHaveBeenCalledTimes(stage === 'headers' ? 0 : 1);
  });

  it('passes cancellation through to the underlying fetch', async () => {
    const { analystReview, fetchMock } = setup();
    const controller = new AbortController();
    fetchMock.mockImplementationOnce(
      (_path, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () => reject(options.signal?.reason), { once: true });
        }),
    );
    const result = expect(analystReview.read(scanId, findingId, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    controller.abort();
    await result;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
