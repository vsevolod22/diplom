import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readChatConsent, saveChatConsent, subscribeChatConsent } from './chatConsent';
import { transitionScanSession } from './scanSession';

const endpoint = '/api/v1/auth/chat-consent';
const client = new QueryClient();
const owner = 'consent-owner';
const version = 'a'.repeat(64);
const revision = 'b'.repeat(32);
const nextRevision = 'c'.repeat(32);
const signal = () => new AbortController().signal;

beforeEach(() => transitionScanSession(owner, client, true));
afterEach(() => {
  transitionScanSession(null, client, true);
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('uses only a known source for an active account grant', async () => {
  const grant = { subject: owner, policyVersion: version, revision };
  const headers = { 'X-Chat-Consent-Source': 'github' };
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(grant, { headers }))
      .mockResolvedValueOnce(Response.json(grant, { headers: { 'X-Chat-Consent-Source': 'unknown' } }))
      .mockResolvedValueOnce(Response.json({ ...grant, policyVersion: null }, { headers })),
  );
  expect((await readChatConsent(owner, signal())).source).toBe('github');
  expect((await readChatConsent(owner, signal())).source).toBeUndefined();
  expect((await readChatConsent(owner, signal())).source).toBeUndefined();
});

it('reads and writes only the exact same-origin consent contract and invalidates after confirmed writes', async () => {
  const missing = { subject: owner, policyVersion: null, revision: null };
  const granted = { subject: owner, policyVersion: version, revision };
  const revoked = { subject: owner, policyVersion: null, revision: nextRevision };
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(missing))
    .mockResolvedValueOnce(Response.json(granted))
    .mockResolvedValueOnce(Response.json(revoked));
  vi.stubGlobal('fetch', fetcher);
  const listener = vi.fn();
  const stop = subscribeChatConsent(listener);
  try {
    await expect(readChatConsent(owner, signal())).resolves.toEqual(missing);
    expect(listener).not.toHaveBeenCalled();
    await expect(saveChatConsent(owner, version, null, signal())).resolves.toEqual(granted);
    await expect(saveChatConsent(owner, null, revision, signal())).resolves.toEqual(revoked);
    const common = {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    };
    expect(fetcher.mock.calls).toEqual([
      [endpoint, { ...common, method: 'GET' }],
      [
        endpoint,
        {
          ...common,
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...granted, revision: null }),
        },
      ],
      [
        endpoint,
        {
          ...common,
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...revoked, revision }),
        },
      ],
    ]);
    expect(listener.mock.calls).toEqual([[owner], [owner]]);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  } finally {
    stop();
  }
});

it.each([
  { subject: 'other-owner', policyVersion: null, revision: null },
  { subject: owner, policyVersion: null, revision, extra: true },
  { subject: owner, policyVersion: version.toUpperCase(), revision },
  { subject: owner, policyVersion: `${version.slice(1)}\n`, revision },
  { subject: owner, policyVersion: version, revision: null },
  { subject: owner, policyVersion: null, revision: `${revision.slice(1)}\n` },
  { subject: owner, policyVersion: null, revision: 'z'.repeat(32) },
  { subject: owner, policyVersion: null, revision: 123 },
  { subject: owner, policyVersion: null },
  null,
])('rejects a non-contract read response: %j', async (body) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(body)),
  );
  await expect(readChatConsent(owner, signal())).rejects.toMatchObject({ code: 'invalid-response' });
});

it('rejects invalid input and write receipts with a mismatched policy or a null revision', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ subject: owner, policyVersion: version, revision: nextRevision }))
    .mockResolvedValueOnce(Response.json({ subject: owner, policyVersion: null, revision: null }));
  vi.stubGlobal('fetch', fetcher);
  const listener = vi.fn();
  const stop = subscribeChatConsent(listener);
  try {
    await expect(saveChatConsent(owner, 'invalid', revision, signal())).rejects.toMatchObject({
      code: 'invalid-input',
    });
    await expect(saveChatConsent(owner, null, 'invalid', signal())).rejects.toMatchObject({
      code: 'invalid-input',
    });
    expect(fetcher).not.toHaveBeenCalled();
    await expect(saveChatConsent(owner, null, revision, signal())).rejects.toMatchObject({
      code: 'invalid-response',
    });
    await expect(saveChatConsent(owner, null, revision, signal())).rejects.toMatchObject({
      code: 'invalid-response',
    });
    expect(listener).not.toHaveBeenCalled();
  } finally {
    stop();
  }
});

it('exposes the specific revision conflict without retrying the write or notifying subscribers', async () => {
  const current = { subject: owner, policyVersion: version, revision: nextRevision };
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ errorCode: 'CHAT_CONSENT_CHANGED' }, { status: 409 }))
    .mockResolvedValueOnce(Response.json(current))
    .mockResolvedValueOnce(Response.json({ errorCode: 'DIFFERENT_ERROR' }, { status: 409 }));
  vi.stubGlobal('fetch', fetcher);
  const listener = vi.fn();
  const stop = subscribeChatConsent(listener);
  try {
    await expect(saveChatConsent(owner, null, revision, signal())).rejects.toMatchObject({
      code: 'CHAT_CONSENT_CHANGED',
      status: 409,
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    await expect(readChatConsent(owner, signal())).resolves.toEqual(current);
    await expect(saveChatConsent(owner, null, nextRevision, signal())).rejects.toMatchObject({
      code: 'request-failed',
      status: 409,
    });
    expect(listener).not.toHaveBeenCalled();
  } finally {
    stop();
  }
});

it('aborts on a session generation change and discards even a late response from the same subject', async () => {
  let finish!: (response: Response) => void;
  const fetcher = vi.fn<typeof fetch>(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal('fetch', fetcher);
  const listener = vi.fn();
  const stop = subscribeChatConsent(listener);
  try {
    await expect(readChatConsent('other-owner', signal())).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).not.toHaveBeenCalled();
    const request = saveChatConsent(owner, null, revision, signal());
    const rejected = expect(request).rejects.toMatchObject({ name: 'AbortError' });
    transitionScanSession(owner, client, true);
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    finish(Response.json({ subject: owner, policyVersion: null, revision: nextRevision }));
    await rejected;
    expect(listener).not.toHaveBeenCalled();
  } finally {
    stop();
  }
});

it('uses storage events only as invalidation for the active subject, and detaches on unsubscribe', () => {
  const listener = vi.fn();
  const stop = subscribeChatConsent(listener);
  const event = (storageArea: Storage, key = 'chat-consent:invalidate') =>
    new StorageEvent('storage', { key, oldValue: '1', storageArea });
  try {
    window.dispatchEvent(event(sessionStorage));
    window.dispatchEvent(event(localStorage, 'unrelated'));
    expect(listener).not.toHaveBeenCalled();
    window.dispatchEvent(event(localStorage));
    expect(listener.mock.calls).toEqual([[owner]]);
    transitionScanSession(null, client);
    window.dispatchEvent(event(localStorage));
    expect(listener).toHaveBeenCalledTimes(1);
  } finally {
    stop();
  }
  transitionScanSession(owner, client);
  window.dispatchEvent(event(localStorage));
  expect(listener).toHaveBeenCalledTimes(1);
});
