import { webcrypto } from 'node:crypto';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import {
  createAdvisoryTranslationClient,
  TranslationError,
  translationErrorMessage,
} from '@/shared/api/scans/advisoryTranslationClient';
import {
  translationContextSchema,
  translationReplySchema,
  translationRequestSchema,
  translationSourceVersion,
  type TranslationIntent,
} from '@/shared/api/scans/advisoryTranslationContract';
import {
  backendTranslation,
  contextFor,
  finding,
  replyFor,
  translationApi,
} from './advisoryTranslationFixtures';
import { allowAutomationDisclosure } from '@/shared/api/scans/reportAutomation';
import { json } from './llmChatFixtures';

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  transitionScanSession('alice', new QueryClient(), true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const signal = () => new AbortController().signal;
const consentFor = (value = contextFor()) => ({
  accepted: true as const,
  policyVersion: value.policyVersion!,
});

it.each(['automatic', 'manual'] as const)(
  'sends the exact text-free %s POST DTO accepted by the backend',
  async (intent) => {
    const api = translationApi();
    const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
    const context = await client.context(
      api.context.scanId,
      { findingId: finding.findingId, assessmentIndex: 0 },
      signal(),
    );
    expect(context.disclosure?.automaticDispatch).toBe('account-preference');
    expect(allowAutomationDisclosure(context.disclosure, 'translation')).toBe(true);
    expect(api.requests).toHaveLength(1);
    expect(api.requests[0].init.method).toBe('GET'); // Capability metadata never dispatches a translation.
    const result = await client.translate(context, consentFor(context), intent, signal());
    expect(translationContextSchema.parse(api.context)).toEqual(context);
    expect(await translationSourceVersion(finding.cveId, finding.advisory!.assessments[0])).toBe(
      context.sourceVersion,
    );
    expect(
      backendTranslation.validateTranslationReply(result.translation, {
        title: finding.advisory!.assessments[0].title.value,
        description: finding.advisory!.assessments[0].description.value,
      }),
    ).toEqual(result.translation);
    expect(api.requests.map((request) => request.init.method)).toEqual(['GET', 'POST']);
    const post = api.requests[1];
    const body = JSON.parse(String(post.init.body));
    expect(body).toEqual({
      reportVersion: context.reportVersion,
      findingId: context.findingId,
      assessmentIndex: 0,
      sourceVersion: context.sourceVersion,
      targetLanguage: 'ru',
      intent,
      consent: consentFor(context),
    });
    expect(backendTranslation.translationRequest(body)).toMatchObject({
      findingId: context.findingId,
      sourceVersion: context.sourceVersion,
      intent,
    });
    expect(post.path).toBe(`/api/v1/browser/scans/${context.scanId}/llm/translation`);
    expect(post.init).toMatchObject({ credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
    expect(api.requests[0].path).toBe(
      `/api/v1/browser/scans/${context.scanId}/llm/translation/context?findingId=${context.findingId}&assessmentIndex=0`,
    );
    expect(String(post.init.body)).not.toMatch(
      /Package issue|contains a vulnerability|apiKey|question|history/,
    );
  },
);

it.each([false, true, 'server', 'always', null, undefined])(
  'rejects ambiguous or unsupported automaticDispatch %j in both strict context decoding and automation disclosure',
  async (automaticDispatch) => {
    const context = contextFor();
    const disclosure = { ...context.disclosure, automaticDispatch };
    const wire = { ...context, disclosure };
    expect(translationContextSchema.safeParse(wire).success).toBe(false);
    expect(allowAutomationDisclosure(disclosure, 'translation')).toBe(false);
    const fetcher = vi.fn<typeof fetch>(async () => json(wire));
    const client = createAdvisoryTranslationClient(scanSession(), fetcher);
    await expect(
      client.context(context.scanId, { findingId: finding.findingId, assessmentIndex: 0 }, signal()),
    ).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]?.method).toBe('GET');
  },
);

it('fails closed on unaccepted consent, changed policy, invalid selection and extra DTO keys, with zero POST', async () => {
  const api = translationApi();
  const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
  for (const consent of [
    { ...consentFor(), accepted: false },
    { ...consentFor(), policyVersion: 'f'.repeat(64) },
    { ...consentFor(), text: 'unexpected' },
  ]) {
    await expect(
      client.translate(api.context, consent as ReturnType<typeof consentFor>, 'automatic', signal()),
    ).rejects.toThrow();
  }
  for (const intent of [undefined, null, true, 'retry']) {
    await expect(
      client.translate(api.context, consentFor(), intent as TranslationIntent, signal()),
    ).rejects.toThrow();
  }
  for (const assessmentIndex of [-1, 16, 0.5]) {
    await expect(
      client.context(api.context.scanId, { findingId: finding.findingId, assessmentIndex }, signal()),
    ).rejects.toThrow();
  }
  expect(api.requests).toHaveLength(0);
  expect(
    translationRequestSchema.safeParse({
      reportVersion: api.context.reportVersion,
      findingId: finding.findingId,
      assessmentIndex: 0,
      sourceVersion: api.context.sourceVersion,
      targetLanguage: 'en',
      intent: 'automatic',
      consent: consentFor(),
    }).success,
  ).toBe(false);
});

for (const change of [
  'report',
  'finding',
  'index',
  'sourceVersion',
  'source',
  'language',
  'model',
  'target',
  'extra',
  'markup',
  'missing',
] as const) {
  it(`rejects ${change} in a completed response instead of publishing a false translation`, async () => {
    const api = translationApi();
    const reply = replyFor() as Record<string, unknown>;

    if (change === 'report') {
      reply.reportVersion = 'f'.repeat(64);
    }

    if (change === 'finding') {
      reply.findingId = `vuln-${'f'.repeat(64)}`;
    }

    if (change === 'index') {
      reply.assessmentIndex = 1;
    }

    if (change === 'sourceVersion') {
      reply.sourceVersion = 'f'.repeat(64);
    }

    if (change === 'source') {
      reply.source = { ...api.context.source, source: 'alpine' };
    }

    if (change === 'language') {
      reply.source = { ...api.context.source, language: 'ru' };
    }

    if (change === 'model') {
      reply.model = 'another/model';
    }

    if (change === 'target') {
      reply.targetLanguage = 'en';
    }

    if (change === 'extra') {
      reply.severity = 'LOW';
    }

    if (change === 'markup') {
      reply.translation = { title: '<img src=x>', description: null };
    }

    if (change === 'missing') {
      reply.translation = { title: null, description: null };
    }

    api.post = async () => json(reply);
    const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
    await expect(client.translate(api.context, consentFor(), 'automatic', signal())).rejects.toThrow();
    expect(api.requests.filter((request) => request.init.method === 'POST')).toHaveLength(1);
  });
}

it('keeps CVE and Debian TEMP source identities distinct without inventing CVE mappings', () => {
  const temp = {
    ...finding,
    findingId: `vuln-${'f'.repeat(64)}`,
    cveId: 'TEMP-1234567-ABCDEF',
    ecosystem: 'deb' as const,
  };
  const cveContext = contextFor();
  const tempContext = contextFor(temp);
  expect(tempContext.findingId).not.toBe(cveContext.findingId);
  expect(tempContext.sourceVersion).not.toBe(cveContext.sourceVersion);
  expect(translationReplySchema.parse(replyFor(tempContext)).findingId).toBe(temp.findingId);
});

for (const status of [401, 403, 404, 429, 503]) {
  it(`does not retry or echo diagnostics for HTTP ${status}`, async () => {
    const api = translationApi();
    api.post = async () =>
      json(
        {
          errorCode: status === 429 ? 'LLM_QUOTA_EXCEEDED' : 'LLM_PROVIDER_UNAVAILABLE',
          diagnostics: 'private diagnostic',
        },
        status,
      );
    const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
    const failure = await client
      .translate(api.context, consentFor(), 'automatic', signal())
      .catch((error) => error);
    expect(failure.message).not.toContain('private diagnostic');
    expect(api.requests).toHaveLength(1);
  });
}

it.each([
  [403, {}, 'LLM_CONSENT_REQUIRED'],
  [403, { diagnostic: 'private diagnostic' }, 'ACCESS'],
  [409, {}, 'INVALID'],
] as const)('validates the consent rejection at HTTP %s with extras %j', async (status, extras, code) => {
  const api = translationApi();
  api.post = async () => json({ errorCode: 'LLM_CONSENT_REQUIRED', ...extras }, status);
  const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
  await expect(client.translate(api.context, consentFor(), 'automatic', signal())).rejects.toMatchObject({
    code,
  });
  expect(api.requests).toHaveLength(1);
});

for (const kind of ['content-type', 'oversize', 'length', 'utf8', 'redirect'] as const) {
  it.each([200, 403])(`rejects unsafe ${kind} wire delivery at HTTP %s`, async (status) => {
    const api = translationApi();
    const value = status === 403 ? { errorCode: 'LLM_CONSENT_REQUIRED' } : replyFor();
    api.post = async () => {
      if (kind === 'content-type') {
        return new Response(JSON.stringify(value), { status, headers: { 'content-type': 'text/html' } });
      }

      if (kind === 'oversize') {
        return new Response(' '.repeat(status === 403 ? 8193 : 65537), {
          status,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (kind === 'length') {
        return new Response(JSON.stringify(value), {
          status,
          headers: { 'content-type': 'application/json', 'content-length': '1' },
        });
      }

      if (kind === 'utf8') {
        return new Response(new Uint8Array([0xff]), {
          status,
          headers: { 'content-type': 'application/json' },
        });
      }

      const response = json(value, status);
      Object.defineProperty(response, 'redirected', { value: true });

      return response;
    };
    const client = createAdvisoryTranslationClient(scanSession(), api.fetcher);
    await expect(client.translate(api.context, consentFor(), 'automatic', signal())).rejects.toMatchObject({
      code: 'INVALID',
    });
    expect(api.requests).toHaveLength(1);
  });
}

it.each([
  [401, 'SESSION'],
  [403, 'ACCESS'],
  [404, 'REPORT_UNAVAILABLE'],
  [503, 'LLM_HISTORY_UNAVAILABLE'],
])('preserves the finite readiness error for HTTP %s in the translation client', async (status, code) => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    json({ errorCode: code, diagnostic: 'private readiness diagnostic' }, status),
  );
  const client = createAdvisoryTranslationClient(scanSession(), fetcher);
  const failure = await client.readiness(contextFor().scanId, signal()).catch((error) => error);
  expect(failure).toBeInstanceOf(TranslationError);
  expect(failure.code).toBe(code);
  expect(translationErrorMessage(failure)).not.toContain('private readiness diagnostic');
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('bounds noncooperative fetch timeout and never resends automatically', async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn<typeof fetch>(() => new Promise(() => {}));
  const client = createAdvisoryTranslationClient(scanSession(), fetcher);
  const rejected = expect(
    client.translate(contextFor(), consentFor(), 'automatic', signal()),
  ).rejects.toMatchObject({
    code: 'TIMEOUT',
  });
  await vi.advanceTimersByTimeAsync(45_001);
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(59_998);
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await rejected;
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('aborts a pending read and rejects late results after same-owner reauthentication', async () => {
  let finish!: (response: Response) => void;
  let requestSignal: AbortSignal | null | undefined;
  const fetcher = vi.fn<typeof fetch>((_input, init) => {
    requestSignal = init?.signal;

    return new Promise<Response>((resolve) => {
      finish = resolve;
    });
  });
  const client = createAdvisoryTranslationClient(scanSession(), fetcher);
  const rejected = expect(
    client.context(contextFor().scanId, { findingId: finding.findingId, assessmentIndex: 0 }, signal()),
  ).rejects.toMatchObject({ code: 'SESSION' });
  transitionScanSession('alice', new QueryClient(), true);
  finish(json(contextFor()));
  await rejected;
  expect(requestSignal?.aborted).toBe(true);
});
