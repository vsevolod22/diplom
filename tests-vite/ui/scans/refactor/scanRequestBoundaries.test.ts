import { afterEach, expect, it, vi } from 'vitest';
import { createAuthorizedScanTransport, ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import {
  ReportCursorResetError,
  ReportQueryError,
  ReportViewContractError,
} from '@/shared/api/scans/reportView';
import type { ScanCheck } from '@/shared/api/scans/scanTransport';
import { scanId } from '../reportViewSynthetic';

afterEach(() => vi.unstubAllGlobals());

const session = { subject: 'a', currentSubject: () => 'a' };
const base = '/api/v1/browser/scans';

it('sends each ordered nonempty image check set unchanged and rejects invalid sets before fetch', async () => {
  const send = vi.fn(async () => Response.json({ scanId, statusUrl: 'https://internal.invalid' }));
  vi.stubGlobal('fetch', send);
  const transport = createAuthorizedScanTransport(session);
  const intent = { imageReference: 'alpine:3', idempotencyKey: 'key', scope: 'image' as const };
  const order: ScanCheck[] = ['secret', 'sbom', 'vuln', 'config'];

  for (let mask = 1; mask < 16; mask++) {
    const checks = order.filter((_, position) => mask & (1 << position));
    const body = { ...intent, checks };
    await expect(transport.create(body)).resolves.toEqual({ scanId });
    expect(send).toHaveBeenLastCalledWith(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: undefined,
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
    });
  }

  for (const checks of [[], ['config', 'secret'], ['vuln', 'vuln'], ['other'], [...order, 'config']]) {
    await expect(transport.create({ ...intent, checks: checks as ScanCheck[] })).rejects.toThrow(
      'Недопустимый набор проверок',
    );
  }

  expect(send).toHaveBeenCalledTimes(15);
});

for (const part of ['results', 'sbom', 'vuln'] as const) {
  it(`${part}: only report-v1 translates cursor errors and invalid JSON`, async () => {
    const read = createAuthorizedScanTransport(session)[part];
    const send = vi.fn();
    vi.stubGlobal('fetch', send);
    const { signal } = new AbortController();
    const query = { view: 'report-v1' as const };
    for (const [status, errorCode, error] of [
      [400, 'INVALID_REPORT_QUERY', ReportQueryError],
      [400, 'INVALID_PAGINATION', ReportViewContractError],
      [400, 'REPORT_CURSOR_QUERY_MISMATCH', ReportCursorResetError],
      [409, 'REPORT_CURSOR_STALE', ReportCursorResetError],
      [409, 'INVALID_REPORT_QUERY', ScanHttpError],
      [503, 'REPORT_CURSOR_STALE', ScanHttpError],
    ] as const) {
      send.mockImplementation(() => Response.json({ errorCode }, { status }));
      const failure = await read(scanId, undefined, signal, query).catch((cause: unknown) => cause);
      expect(failure).toBeInstanceOf(error);
      expect(Object.getPrototypeOf(failure)).toBe(error.prototype);
      expect(send).toHaveBeenLastCalledWith(
        expect.stringMatching(`^${base}/${scanId}/${part}\\?view=report-v1&`),
        expect.objectContaining({ method: 'GET', signal }),
      );
      await expect(read(scanId, '0', signal)).rejects.toMatchObject({ status, code: errorCode });
      expect(send).toHaveBeenLastCalledWith(
        `${base}/${scanId}/${part}?limit=50&cursor=0`,
        expect.objectContaining({ method: 'GET', signal }),
      );
    }

    send.mockImplementation(() => new Response('{'));
    await expect(read(scanId, undefined, signal, query)).rejects.toBeInstanceOf(ReportViewContractError);
    await expect(read(scanId)).rejects.toBeInstanceOf(SyntaxError);
    expect(send).toHaveBeenCalledTimes(14);
  });

  it(`${part}: an owner change while decoding an error wins over the cursor reset`, async () => {
    let subject = 'a';
    const transport = createAuthorizedScanTransport({ subject, currentSubject: () => subject });
    const send = vi.fn(async () => ({
      ok: false,
      status: 409,
      json: async () => {
        subject = 'b';

        return { errorCode: 'REPORT_CURSOR_STALE' };
      },
    }));
    vi.stubGlobal('fetch', send);
    await expect(transport[part](scanId, undefined, undefined, { view: 'report-v1' })).rejects.toThrow(
      'Сессия изменилась: ответ отклонён',
    );
    expect(send).toHaveBeenCalledTimes(1);
  });
}
