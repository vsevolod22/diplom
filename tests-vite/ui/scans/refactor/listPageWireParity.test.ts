import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAuthorizedScanTransport,
  ScanAccessError,
  ScanHttpError,
  ScanNotFoundError,
} from '@/shared/api/scans/httpScanTransport';
import { ScanListIdentityError } from '@/shared/api/scans/scanTransport';

const SUBJECT = 'alice';
const FIRST_PAGE_URL = '/api/v1/browser/scans?limit=50';
const CURSOR = '100:90';
const NEXT_PAGE_URL = '/api/v1/browser/scans?limit=50&cursor=100%3A90';
const DIGEST = `sha256:${'a'.repeat(64)}`;

function row(sequence: number) {
  return {
    scanId: `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`,
    state: 'completed',
    digest: DIGEST,
    platform: 'linux/amd64',
    targetLabel: `registry-1.docker.io/library/alpine@${DIGEST}`,
  };
}

function transport(currentSubject: () => string | null = () => SUBJECT) {
  return createAuthorizedScanTransport({ subject: SUBJECT, currentSubject });
}

function stubFetch(...responses: Response[]) {
  const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error('Unexpected fetch'));
  for (const response of responses) {
    fetchMock.mockResolvedValueOnce(response);
  }
  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
}

function expectSingleGet(fetchMock: ReturnType<typeof stubFetch>, url = FIRST_PAGE_URL) {
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith(url, expect.objectContaining({ method: 'GET' }));
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

afterEach(() => vi.unstubAllGlobals());

describe('authorized listPage wire parity', () => {
  it('fetches exactly one bounded page per call, preserving the URL, request options and signal', async () => {
    const first = { ...row(90), createdAt: '2026-10-01T12:34:56.000Z' };
    const last = row(89);
    const fetchMock = stubFetch(
      Response.json({ scans: [{ ...first, createdSeq: 90 }], nextCursor: CURSOR }),
      Response.json({ scans: [last], nextCursor: null }),
    );
    const scans = transport();
    const firstSignal = new AbortController().signal;
    const lastSignal = new AbortController().signal;
    const init = {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
    } satisfies RequestInit;

    const firstPage = await scans.listPage!(undefined, firstSignal);
    expect(firstPage).toStrictEqual({ scans: [{ ...first, percent: null }], nextCursor: CURSOR });
    expect(fetchMock.mock.calls).toEqual([[FIRST_PAGE_URL, { ...init, signal: firstSignal }]]);

    await expect(scans.listPage!(firstPage.nextCursor ?? undefined, lastSignal)).resolves.toStrictEqual({
      scans: [{ ...last, percent: null }],
      nextCursor: null,
    });
    expect(fetchMock.mock.calls).toEqual([
      [FIRST_PAGE_URL, { ...init, signal: firstSignal }],
      [NEXT_PAGE_URL, { ...init, signal: lastSignal }],
    ]);
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(firstSignal);
    expect(fetchMock.mock.calls[1]?.[1]?.signal).toBe(lastSignal);
  });

  it.each([
    { name: 'omitted nextCursor', body: { scans: [row(90)] } },
    { name: 'non-array scans', body: { scans: row(90), nextCursor: null } },
    { name: 'unknown scan state', body: { scans: [{ ...row(90), state: 'safe' }], nextCursor: null } },
    {
      name: 'invalid createdAt',
      body: { scans: [{ ...row(90), createdAt: 'not-a-date' }], nextCursor: null },
    },
    { name: 'encoded response cursor', body: { scans: [row(90)], nextCursor: '100%3A90' } },
  ])('rejects a 200 with $name without falling back', async ({ body }) => {
    const fetchMock = stubFetch(Response.json(body));
    await expect(transport().listPage!()).rejects.toThrow();
    expectSingleGet(fetchMock);
  });

  it.each([
    { name: 'duplicate scan IDs', body: { scans: [row(90), row(90)], nextCursor: null } },
    {
      name: '51 rows',
      body: { scans: Array.from({ length: 51 }, (_, index) => row(100 - index)), nextCursor: null },
    },
    { name: 'an empty page with a continuation', body: { scans: [], nextCursor: CURSOR } },
  ])('rejects $name with a list identity error and no fallback', async ({ body }) => {
    const fetchMock = stubFetch(Response.json(body));
    await expect(transport().listPage!()).rejects.toThrow(ScanListIdentityError);
    expectSingleGet(fetchMock);
  });

  it.each([CURSOR, '100:91', '101:89'])(
    'rejects inconsistent continuation %s after one next-page GET',
    async (nextCursor) => {
      const fetchMock = stubFetch(Response.json({ scans: [row(89)], nextCursor }));
      await expect(transport().listPage!(CURSOR)).rejects.toThrow(ScanListIdentityError);
      expectSingleGet(fetchMock, NEXT_PAGE_URL);
    },
  );

  it('rejects malformed JSON on a 200 rather than returning an empty page or retrying', async () => {
    const fetchMock = stubFetch(new Response('{', { headers: { 'Content-Type': 'application/json' } }));
    await expect(transport().listPage!()).rejects.toThrow(SyntaxError);
    expectSingleGet(fetchMock);
  });

  it('rejects an invalid input cursor before fetch', async () => {
    const fetchMock = stubFetch();
    await expect(transport().listPage!('100%3A90')).rejects.toThrow(ScanListIdentityError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([401, 403])('preserves ScanAccessError and status %i even without a JSON body', async (status) => {
    const fetchMock = stubFetch(new Response(null, { status }));
    const pending = transport().listPage!();
    await expect(pending).rejects.toThrow(ScanAccessError);
    await expect(pending).rejects.toMatchObject({ status });
    expectSingleGet(fetchMock);
  });

  it('preserves ScanNotFoundError on 404', async () => {
    const fetchMock = stubFetch(new Response(null, { status: 404 }));
    await expect(transport().listPage!()).rejects.toThrow(ScanNotFoundError);
    expectSingleGet(fetchMock);
  });

  it.each([
    { status: 400, code: 'INVALID_PAGINATION' },
    { status: 409, code: null },
    { status: 429, code: 'SCAN_CAPACITY' },
    { status: 503, code: 'SCANNER_UNAVAILABLE' },
  ])('preserves ScanHttpError on $status without retrying', async ({ status, code }) => {
    const response =
      status === 429
        ? Response.json(
            { errorCode: code, retryAfterSeconds: 7 },
            { status, headers: { 'Retry-After': '7' } },
          )
        : Response.json(code === null ? {} : { errorCode: code }, { status });
    const fetchMock = stubFetch(response);
    const pending = transport().listPage!();
    await expect(pending).rejects.toThrow(ScanHttpError);
    await expect(pending).rejects.toMatchObject({
      status,
      code,
      retryAfterSeconds: status === 429 ? 7 : null,
    });
    expectSingleGet(fetchMock);
  });

  it('preserves the typed 503 even if its body is malformed JSON', async () => {
    const fetchMock = stubFetch(
      new Response('{', { status: 503, headers: { 'Content-Type': 'application/json' } }),
    );
    const pending = transport().listPage!();
    await expect(pending).rejects.toThrow(ScanHttpError);
    await expect(pending).rejects.toMatchObject({ status: 503, code: null });
    expectSingleGet(fetchMock);
  });

  it('rejects before fetch if the bound session is already stale', async () => {
    const fetchMock = stubFetch();
    await expect(transport(() => null).listPage!()).rejects.toThrow('Сессия изменилась');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    { transition: 'A → B', newSubject: 'bob', status: 200 },
    { transition: 'A → logout → A', newSubject: SUBJECT, status: 200 },
    { transition: 'A → logout → A', newSubject: SUBJECT, status: 503 },
  ])('discards a deferred $status JSON body after $transition', async ({ newSubject, status }) => {
    const reading = deferred();
    const release = deferred();
    const response = Response.json(
      status === 200 ? { scans: [row(90)], nextCursor: null } : { errorCode: 'SCANNER_UNAVAILABLE' },
      { status },
    );
    const readJson = response.json.bind(response);
    vi.spyOn(response, 'json').mockImplementation(async () => {
      reading.resolve();
      await release.promise;

      return readJson();
    });
    const fetchMock = stubFetch(response);
    let current: { subject: string | null; generation: number } = { subject: SUBJECT, generation: 1 };
    const boundGeneration = current.generation;
    const scans = transport(() => (current.generation === boundGeneration ? current.subject : null));

    const pending = scans.listPage!();
    await Promise.race([
      reading.promise,
      pending.then(() => {
        throw new Error('listPage settled before reading the response body');
      }),
    ]);

    if (newSubject === SUBJECT) {
      current = { subject: null, generation: current.generation + 1 };
    }

    current = { subject: newSubject, generation: current.generation + 1 };
    release.resolve();

    await expect(pending).rejects.toThrow('Сессия изменилась');
    expectSingleGet(fetchMock);
  });

  it('does not publish a page if the owner changes after JSON resolves but before listPage settles', async () => {
    const response = Response.json({ scans: [row(90)], nextCursor: null });
    const readJson = response.json.bind(response);
    let currentSubject: string | null = SUBJECT;
    const events: string[] = [];
    vi.spyOn(response, 'json').mockImplementation(() => {
      const json = readJson();
      void json.then(async () => {
        // Let the post-JSON guard and the direct baseline's settlement run, but flip before
        // listPage resumes from the generated call. No timers or mocks at the client boundary.
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        currentSubject = null;
        events.push('owner changed');
      });

      return json;
    });
    const fetchMock = stubFetch(response);

    await transport(() => currentSubject).listPage!().then(
      () => {
        events.push('page returned');
      },
      (error: unknown) => {
        expect(error).toBeInstanceOf(Error);
        expect(error).toHaveProperty('message', expect.stringContaining('Сессия изменилась'));
        events.push('session rejected');
      },
    );
    expectSingleGet(fetchMock);
    expect([
      ['page returned', 'owner changed'], // The manual baseline can settle before the flip.
      ['owner changed', 'session rejected'],
    ]).toContainEqual(events);
  });
});
