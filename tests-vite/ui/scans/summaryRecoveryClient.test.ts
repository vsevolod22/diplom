import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import {
  createSummaryClient,
  summaryContextSchema,
  SummaryError,
  summaryErrorMessage,
  type SummaryClient,
  type SummaryContext,
  type SummaryFailureDiagnostic,
  type SummaryReply,
} from '@/shared/api/scans/llmSummaryClient';

const queryClient = new QueryClient();
const scanId = '00000000-0000-4000-8000-000000000038';
const tuple = {
  scanId,
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/amd64' as const,
  reportVersion: 'b'.repeat(64),
};
const context: SummaryContext = {
  ...tuple,
  enabled: true,
  policyVersion: 'c'.repeat(64),
  disclosure: {
    provider: 'OpenRouter',
    model: 'dots-studio/dots-3-note-preview:free',
    providers: ['atlas-cloud/fp8'],
    region: 'global',
    retention: 'no-training',
    operatorApprovedRouting: true,
    providerComplianceNotProvenByDeclaration: true,
    requestBudgetUsd: 0,
    freeOnly: true,
    maxPrice: { prompt: 0, completion: 0, request: 0 },
    data: 'Sanitized scanner findings and coverage; no raw evidence or credentials.',
  },
};
const openRouterDisclosure = context.disclosure;

if (openRouterDisclosure?.provider !== 'OpenRouter') {
  throw new Error('Expected OpenRouter fixture');
}

const reply: SummaryReply = {
  ...tuple,
  hypotheses: [{ kind: 'hypothesis', text: 'Проверьте исходную находку', citations: ['secret-0-1'] }],
  scannerFacts: [{ findingId: 'secret-0-1', check: 'secret', severity: 'UNKNOWN' }],
};
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const signal = () => new AbortController().signal;

beforeEach(() => transitionScanSession('summary-owner', queryClient, true));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  transitionScanSession(null, queryClient, true);
  queryClient.clear();
});

describe('summary recovery client', () => {
  it('reads the existing DTO with one same-origin no-store GET and never sends consent or generation', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(reply));
    const client = createSummaryClient(scanSession(), fetcher);
    expect(await client.existing(context, signal())).toEqual(reply);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe(`/api/v1/browser/scans/${scanId}/llm/summary`);
    expect(fetcher.mock.calls[0][1]).toMatchObject({
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      body: undefined,
      headers: undefined,
      signal: expect.any(AbortSignal),
    });
  });

  it('maps only the exact owner-cache-missing error code to null, without a generation fallback', async () => {
    const response = json({ errorCode: 'LLM_SUMMARY_MISSING' }, 404);
    response.headers.set('X-LLM-Failure-Phase', 'headers');
    response.headers.set('X-LLM-Failure-Reason', 'http_error');
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
    expect(await createSummaryClient(scanSession(), fetcher).existing(context, signal())).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]?.method).toBe('GET');
  });

  it.each([
    [404, 'SCAN_NOT_FOUND'],
    [500, 'LLM_SUMMARY_MISSING'],
    [503, 'LLM_SUMMARY_MISSING'],
    [401, 'LLM_SUMMARY_MISSING'],
    [401, 'AUTH_REQUIRED'],
    [403, 'FORBIDDEN'],
    [409, 'LLM_STALE_REPORT'],
    [409, 'LLM_STALE_POLICY'],
    [503, 'LLM_CONFIGURATION_UNAVAILABLE'],
    [404, 'LLM_SUMMARY_MISSING_EXTRA'],
  ])('does not turn HTTP %s / %s into a cache miss', async (status, errorCode) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ errorCode }, status));
    await expect(
      createSummaryClient(scanSession(), fetcher).existing(context, signal()),
    ).rejects.toMatchObject({ code: errorCode });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('does not swallow network failures, unknown errors, or successful missing-code bodies', async () => {
    const network = new TypeError('Network failed');
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(network)
      .mockResolvedValueOnce(json({ error: 'missing' }, 404))
      .mockResolvedValueOnce(json({ errorCode: 'LLM_SUMMARY_MISSING' }));
    const client = createSummaryClient(scanSession(), fetcher);
    await expect(client.existing(context, signal())).rejects.toBe(network);
    await expect(client.existing(context, signal())).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    await expect(client.existing(context, signal())).rejects.toMatchObject({ name: 'ZodError' });
  });

  it.each([
    { scanId: '00000000-0000-4000-8000-000000000039' },
    { digest: `sha256:${'d'.repeat(64)}` },
    { reportVersion: 'e'.repeat(64) },
  ])('rejects a cached reply with a different tuple: %j', async (patch) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ ...reply, ...patch }));
    await expect(
      createSummaryClient(scanSession(), fetcher).existing(context, signal()),
    ).rejects.toMatchObject({ code: 'STALE' });
  });

  it.each([
    { ...reply, platform: 'linux/arm64' },
    { ...reply, hypotheses: [] },
    { ...reply, hypotheses: [{ kind: 'fact', text: 'unsafe', citations: ['secret-0-1'] }] },
    { ...reply, hypotheses: [{ kind: 'hypothesis', text: 'unsafe', citations: ['https://evil.invalid'] }] },
    { ...reply, hypotheses: [{ kind: 'hypothesis', text: 'unsafe\u202e', citations: ['secret-0-1'] }] },
    { ...reply, scannerFacts: null },
  ])('applies the existing reply schema to recovered data', async (value) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(value));
    await expect(
      createSummaryClient(scanSession(), fetcher).existing(context, signal()),
    ).rejects.toMatchObject({ name: 'ZodError' });
  });

  it.each(['another-owner', 'summary-owner'])('fences a late reply after transition to %s', async (owner) => {
    let finish!: (response: Response) => void;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const client = createSummaryClient(scanSession(), fetcher);
    const pending = client.existing(context, signal());
    const rejected = expect(pending).rejects.toMatchObject({ code: 'SESSION' });
    const requestSignal = fetcher.mock.calls[0][1]?.signal;
    transitionScanSession(owner, queryClient, true);
    expect(requestSignal?.aborted).toBe(true);
    await rejected;
    const late = json(reply);
    const cancel = vi.spyOn(late.body!, 'cancel');
    finish(late);
    await vi.waitFor(() => expect(cancel).toHaveBeenCalled());
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('fences a late missing response as SESSION, not null, after logout', async () => {
    let finish!: (response: Response) => void;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = createSummaryClient(scanSession(), fetcher).existing(context, signal());
    const rejected = expect(pending).rejects.toMatchObject({ code: 'SESSION' });
    transitionScanSession(null, queryClient, true);
    await rejected;
    finish(json({ errorCode: 'LLM_SUMMARY_MISSING' }, 404));
    await Promise.resolve();
  });

  it('aborts an in-progress response stream on identity change', async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{'));
      },
      cancel,
    });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(stream));
    const pending = createSummaryClient(scanSession(), fetcher).existing(context, signal());
    const rejected = expect(pending).rejects.toMatchObject({ code: 'SESSION' });
    await vi.waitFor(() => expect(stream.locked).toBe(true));
    transitionScanSession('another-owner', queryClient, true);
    await rejected;
    await vi.waitFor(() => expect(cancel).toHaveBeenCalled());
  });

  it('retains the 35-second bound even if fetch ignores abort', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn<typeof fetch>().mockImplementation(() => new Promise(() => {}));
    const pending = createSummaryClient(scanSession(), fetcher).existing(context, signal());
    const rejected = expect(pending).rejects.toMatchObject({ code: 'TIMEOUT' });
    await vi.advanceTimersByTimeAsync(35_000);
    await rejected;
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('retains bounded streamed bytes and rejects an already-aborted request without fetching', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('x'.repeat(65_537)));
    const client = createSummaryClient(scanSession(), fetcher);
    await expect(client.existing(context, signal())).rejects.toMatchObject({ code: 'INVALID' });
    const controller = new AbortController();
    controller.abort();
    await expect(client.existing(context, controller.signal)).rejects.toMatchObject({ code: 'ABORTED' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('keeps legacy controlled mocks compatible while the real client always implements recovery', () => {
    const controlled: SummaryClient = {
      current: () => true,
      context: async () => context,
      summary: async () => reply,
    };
    expect(controlled.existing).toBeUndefined();
    expect(createSummaryClient(scanSession(), vi.fn()).existing).toBeTypeOf('function');
  });
});

describe('summary POST intent', () => {
  it.each([true, undefined])(
    'rejects missing or invalid intent before fetch (summaryResultRead=%s)',
    async (summaryResultRead) => {
      const fetcher = vi.fn<typeof fetch>();
      const client = createSummaryClient(scanSession(), fetcher);
      const args = [{ ...context, summaryResultRead }, signal()];
      await expect(Reflect.apply(client.summary, client, args)).rejects.toMatchObject({
        code: 'INVALID_INTENT',
      });
      for (const intent of [undefined, null, false, 'manual', 'Automatic']) {
        await expect(Reflect.apply(client.summary, client, [...args, intent])).rejects.toMatchObject({
          code: 'INVALID_INTENT',
        });
      }
      expect(fetcher).not.toHaveBeenCalled();
    },
  );

  it.each(['automatic', 'explicit'] as const)(
    'keeps %s intent on the recognized pre-intent public API, without fallback',
    async (intent) => {
      const fetcher = vi.fn<typeof fetch>(async (_, init) => {
        if (init?.method === 'GET') {
          return json({ ...context, summaryResultRead: true });
        }

        const body = JSON.parse(String(init?.body));

        // The old public handler only accepts the original two-field object.
        return Object.keys(body).sort().join(',') === 'consent,reportVersion'
          ? json(reply)
          : json({ errorCode: 'LLM_INVALID_REQUEST' }, 400);
      });
      const client = createSummaryClient(scanSession(), fetcher);
      const publicContext = await client.context(scanId, signal());
      await expect(client.summary(publicContext, signal(), intent)).rejects.toMatchObject({
        code: 'LLM_INVALID_REQUEST',
      });
      expect(fetcher.mock.calls.map(([, init]) => init?.method)).toEqual(['GET', 'POST']);
      expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({
        reportVersion: context.reportVersion,
        consent: { accepted: true, policyVersion: context.policyVersion },
        intent,
      });
    },
  );

  it('keeps the standalone wire shape for valid caller intent', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(reply));
    const client = createSummaryClient(scanSession(), fetcher);
    await expect(client.summary(context, signal(), 'automatic')).resolves.toEqual(reply);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      reportVersion: context.reportVersion,
      consent: { accepted: true, policyVersion: context.policyVersion },
    });
  });
});

describe('summary POST failure diagnostics', () => {
  const providerHeaders = {
    'X-LLM-Failure-Phase': 'headers',
    'X-LLM-Failure-Reason': 'http_error',
    'X-LLM-Provider-Status': '400',
    'X-LLM-Provider-Error-Code': 'invalid_json_schema',
    'X-LLM-Provider-Error-Param': 'response_format',
  };
  const headerDiagnostic = {
    httpStatus: 502,
    phase: 'headers',
    reason: 'http_error',
    providerStatus: 400,
    providerErrorCode: 'invalid_json_schema',
    providerErrorParam: 'response_format',
  };
  const providerDiagnostic = { ...headerDiagnostic, errorCode: 'LLM_PROVIDER_UNAVAILABLE' };
  function failedPost(
    headers: Record<string, string> = providerHeaders,
    body = JSON.stringify({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }),
  ) {
    const response = new Response(body, {
      status: 502,
      headers: { 'Content-Type': 'application/json', ...headers },
    });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);

    return {
      fetcher,
      pending: createSummaryClient(scanSession(), fetcher).summary(context, signal(), 'explicit'),
    };
  }

  it.each([
    'LLM_UNAVAILABLE',
    'LLM_INVALID_REQUEST',
    'LLM_CONSENT_REQUIRED',
    'LLM_STALE_REPORT',
    'LLM_STALE_POLICY',
    'LLM_CONTEXT_LIMIT',
    'LLM_NO_EVIDENCE',
    'LLM_CAPACITY',
    'LLM_REQUEST_ABORTED',
    'LLM_RESPONSE_LIMIT',
    'LLM_SUMMARY_MISSING',
    'LLM_SUMMARY_UNSUPPORTED_REPORT',
    'LLM_PROVIDER_UNAVAILABLE',
    'LLM_PROVIDER_RATE_LIMITED',
    'LLM_PROVIDER_AUTH_FAILED',
    'LLM_INVALID_RESPONSE',
    'LLM_REPORT_UNAVAILABLE',
    'LLM_CONFIGURATION_UNAVAILABLE',
    'LLM_QUOTA_UNAVAILABLE',
    'LLM_QUOTA_EXCEEDED',
    'LLM_HISTORY_UNAVAILABLE',
    'LLM_HISTORY_CONFLICT',
    'LLM_HISTORY_CAPACITY',
    'SCAN_ACCESS_DENIED',
    'SCAN_ACCESS_DISABLED',
    'SCAN_NOT_FOUND',
    'INVALID_BROWSER_REQUEST',
    'UNAUTHORIZED',
    'INVALID_ORIGIN',
    'INVALID_CONTENT_TYPE',
    'AUTH_UNAVAILABLE',
  ])('retains exact allowlisted server body errorCode without requiring headers: %s', async (errorCode) => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json({ errorCode, message: 'private-body' }, 409));
    const pending = createSummaryClient(scanSession(), fetcher).summary(context, signal(), 'explicit');
    await expect(pending).rejects.toHaveProperty('diagnostic', { httpStatus: 409, errorCode });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]?.method).toBe('POST');
  });

  it.each(
    [
      'PRIVATE_SERVER_TEXT',
      'LLM_HISTORY_CONFLICT_EXTRA',
      'llm_history_conflict',
      ' LLM_HISTORY_CONFLICT',
      'LLM_HISTORY_CONFLICT ',
      'x'.repeat(4096),
      '<script>private-body</script>',
      null,
      409,
      ['LLM_HISTORY_CONFLICT'],
      { errorCode: 'LLM_HISTORY_CONFLICT' },
    ].map((value, index) => [index, value] as const),
  )('omits unknown or malformed server body errorCode #%s', async (_index, errorCode) => {
    const { pending } = failedPost({}, JSON.stringify({ errorCode, message: 'private-body' }));
    await expect(pending).rejects.toHaveProperty('diagnostic', { httpStatus: 502 });
    const error = await pending.catch((value: unknown) => value);

    if (!(error instanceof SummaryError)) {
      throw new Error('Expected SummaryError');
    }

    expect(JSON.stringify(error.diagnostic)).not.toMatch(
      /PRIVATE_SERVER_TEXT|private-body|LLM_HISTORY_CONFLICT/,
    );
  });

  it.each([
    {},
    { diagnostic: { errorCode: 'LLM_HISTORY_CONFLICT' } },
    [{ errorCode: 'LLM_HISTORY_CONFLICT' }],
    null,
  ])('does not infer the server code from nested fields or headers: %j', async (body) => {
    const { pending } = failedPost({ 'X-LLM-Error-Code': 'LLM_HISTORY_CONFLICT' }, JSON.stringify(body));
    await expect(pending).rejects.toHaveProperty('diagnostic', { httpStatus: 502 });
  });

  it('retains only header diagnostics when a body with a known code exceeds the byte bound', async () => {
    const { fetcher, pending } = failedPost(
      providerHeaders,
      JSON.stringify({
        errorCode: 'LLM_HISTORY_CONFLICT',
        message: 'x'.repeat(65_536),
      }),
    );
    await expect(pending).rejects.toMatchObject({
      code: 'INVALID',
      httpStatus: 502,
      diagnostic: headerDiagnostic,
    });
    await expect(pending).rejects.not.toHaveProperty('diagnostic.errorCode');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('revalidates widened constructor server codes without deriving them from SummaryError.code', () => {
    const error = new SummaryError('LLM_HISTORY_CONFLICT', 409, {
      httpStatus: 409,
      errorCode: 'PRIVATE_SERVER_TEXT',
    } as unknown as SummaryFailureDiagnostic);
    expect(error.diagnostic).toEqual({ httpStatus: 409 });
    expect(new SummaryError('LLM_HISTORY_CONFLICT', 409, { httpStatus: 409 }).diagnostic).toEqual({
      httpStatus: 409,
    });
  });

  it.each([
    ['LLM_HISTORY_CONFLICT', 'Разбор не сохранён'],
    ['LLM_HISTORY_CAPACITY', 'Хранилище ИИ-разборов заполнено'],
    ['LLM_STALE_POLICY', 'Условия ИИ-разбора изменились'],
    ['LLM_STALE_REPORT', 'Версия отчёта изменилась'],
    ['LLM_CONTEXT_LIMIT', 'не помещаются в контекст модели'],
    ['LLM_NO_EVIDENCE', 'недостаточно находок'],
  ])('explains the specific server rejection %s rather than guessing from HTTP 409', (code, explanation) => {
    const message = summaryErrorMessage(new SummaryError(code, 409));
    expect(message).toContain(explanation);
    expect(message).not.toMatch(/бюджет|оплат|списан|Автоматического повтора нет/i);
  });

  it('does not invent a precise cause for an unrecognized HTTP 409', () => {
    const message = summaryErrorMessage(new SummaryError('PRIVATE_SERVER_TEXT', 409));
    expect(message).toContain('Точная причина неизвестна');
    expect(message).not.toMatch(/PRIVATE_SERVER_TEXT|Хранилище.*заполнено/);
  });

  it.each([
    [502, 'LLM_PROVIDER_UNAVAILABLE', 'content', 'invalid_json'],
    [502, 'LLM_PROVIDER_UNAVAILABLE', 'headers', 'http_error'],
    [429, 'LLM_PROVIDER_RATE_LIMITED', 'headers', 'http_error'],
    [502, 'LLM_PROVIDER_UNAVAILABLE', 'json', 'invalid_json'],
    [502, 'LLM_PROVIDER_UNAVAILABLE', 'content', 'invalid_content'],
    [502, 'LLM_UNAVAILABLE', 'content', 'invalid_json'],
  ])(
    'never retries a failed POST in the browser: HTTP %s / %s / %s / %s',
    async (status, errorCode, phase, reason) => {
      const response = json({ errorCode }, status);
      response.headers.set('X-LLM-Failure-Phase', phase);
      response.headers.set('X-LLM-Failure-Reason', reason);
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
      const error = await createSummaryClient(scanSession(), fetcher)
        .summary(context, signal(), 'explicit')
        .catch((value: unknown) => value);
      expect(error).toMatchObject({ diagnostic: { httpStatus: status, errorCode, phase, reason } });
      const message = summaryErrorMessage(error);
      expect(message.includes('не удалось разобрать как JSON')).toBe(
        errorCode === 'LLM_PROVIDER_UNAVAILABLE' && phase === 'content' && reason === 'invalid_json',
      );
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );

  it('never retries a network failure or fabricates server diagnostics', async () => {
    const network = new TypeError('private-network-text');
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(network);
    const pending = createSummaryClient(scanSession(), fetcher).summary(context, signal(), 'explicit');
    await expect(pending).rejects.toBe(network);
    expect(summaryErrorMessage(network)).not.toContain('private-network-text');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('preserves distinct application and upstream HTTP statuses with only finite provider fields', async () => {
    const { fetcher, pending } = failedPost();
    await expect(pending).rejects.toMatchObject({ code: 'LLM_PROVIDER_UNAVAILABLE', httpStatus: 502 });
    await expect(pending).rejects.toHaveProperty('diagnostic', providerDiagnostic);
    const error = await pending.catch((value: SummaryError) => value);
    expect(error).toBeInstanceOf(SummaryError);

    if (!(error instanceof SummaryError)) {
      throw new Error('Expected SummaryError');
    }

    expect(Object.isFrozen(error.diagnostic)).toBe(true);
    expect(summaryErrorMessage(error)).not.toContain('invalid_json_schema');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]?.method).toBe('POST');
  });

  it.each([undefined, 'rate_limit_exceeded', 'insufficient_quota', 'private-provider-code'])(
    'explains upstream 429 separately from local budget without inventing its cause: %s',
    async (providerErrorCode) => {
      const { fetcher, pending } = failedPost({
        'X-LLM-Failure-Phase': 'headers',
        'X-LLM-Failure-Reason': 'http_error',
        'X-LLM-Provider-Status': '429',
        ...(providerErrorCode ? { 'X-LLM-Provider-Error-Code': providerErrorCode } : {}),
      });
      const error = await pending.catch((value: unknown) => value);
      expect(error).toBeInstanceOf(SummaryError);
      expect(error).toMatchObject({
        code: 'LLM_PROVIDER_UNAVAILABLE',
        httpStatus: 502,
        diagnostic: { providerStatus: 429, phase: 'headers', reason: 'http_error' },
      });
      const message = summaryErrorMessage(error);
      expect(message).toContain('Провайдер ИИ ограничил запрос.');
      expect(message).toContain('не означает, что бюджет аккаунта исчерпан');
      expect(message).not.toMatch(/HTTP 429|Код провайдера:/);
      expect(message).not.toMatch(/private-provider-code|LLM_SUMMARY_MISSING/);
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );

  it('does not infer an upstream 429 from application status or local quota errors', () => {
    for (const code of [
      'LLM_QUOTA_EXCEEDED',
      'LLM_QUOTA_UNAVAILABLE',
      'LLM_BUDGET_EXCEEDED',
      'LLM_PROVIDER_UNAVAILABLE',
    ]) {
      const message = summaryErrorMessage(new SummaryError(code, 429));
      expect(message).not.toContain('Провайдер ИИ ограничил запрос');
      expect(message).not.toContain('HTTP 429');
    }
    const limited = summaryErrorMessage(new SummaryError('LLM_PROVIDER_RATE_LIMITED', 503));
    expect(limited).toContain('Провайдер ИИ ограничил запрос');
    expect(limited).not.toContain('HTTP 429');
    expect(limited).not.toContain('Код провайдера:');
  });

  it.each([
    'invalid_json_schema',
    'invalid_request_error',
    'unsupported_parameter',
    'unsupported_value',
    'invalid_value',
    'context_length_exceeded',
    'model_not_found',
    'rate_limit_exceeded',
    'insufficient_quota',
    'invalid_api_key',
    'server_error',
  ])('preserves exact allowlisted provider error code %s', async (providerErrorCode) => {
    const { pending } = failedPost({ ...providerHeaders, 'X-LLM-Provider-Error-Code': providerErrorCode });
    await expect(pending).rejects.toHaveProperty('diagnostic', { ...providerDiagnostic, providerErrorCode });
  });

  it.each([
    'response_format',
    'response_format.type',
    'response_format.json_schema',
    'response_format.json_schema.schema',
    'response_format.json_schema.strict',
    'model',
    'messages',
    'max_completion_tokens',
    'reasoning_effort',
    'service_tier',
    'store',
    'stream',
    'n',
  ])('preserves exact allowlisted provider error parameter %s', async (providerErrorParam) => {
    const { pending } = failedPost({ ...providerHeaders, 'X-LLM-Provider-Error-Param': providerErrorParam });
    await expect(pending).rejects.toHaveProperty('diagnostic', { ...providerDiagnostic, providerErrorParam });
  });

  it.each([201, 299, 300, 400, 401, 429, 502, 599])(
    'retains backend-supported non-200 upstream status %s',
    async (providerStatus) => {
      const { pending } = failedPost({ ...providerHeaders, 'X-LLM-Provider-Status': String(providerStatus) });
      await expect(pending).rejects.toHaveProperty('diagnostic', { ...providerDiagnostic, providerStatus });
    },
  );

  it.each(
    [
      '',
      '199',
      '200',
      '600',
      '0400',
      '+400',
      '400.0',
      '4e2',
      '400, 401',
      '400 private',
      'x'.repeat(4096),
    ].map((status) => [status.length > 32 ? 'oversized' : status, status]),
  )('drops invalid upstream status and dependent details: %s', async (_label, status) => {
    const { pending } = failedPost({ ...providerHeaders, 'X-LLM-Provider-Status': status });
    await expect(pending).rejects.toHaveProperty('diagnostic', {
      httpStatus: 502,
      errorCode: 'LLM_PROVIDER_UNAVAILABLE',
      phase: 'headers',
      reason: 'http_error',
    });
  });

  it('requires upstream status but allows independently absent or unrecognized code and parameter', async () => {
    const noStatus = Object.fromEntries(
      Object.entries(providerHeaders).filter(([key]) => key !== 'X-LLM-Provider-Status'),
    );
    await expect(failedPost(noStatus).pending).rejects.toHaveProperty('diagnostic', {
      httpStatus: 502,
      errorCode: 'LLM_PROVIDER_UNAVAILABLE',
      phase: 'headers',
      reason: 'http_error',
    });
    for (const value of [
      '',
      'INVALID_JSON_SCHEMA',
      'messages[0].content',
      'private-provider-text',
      'x'.repeat(4096),
    ]) {
      await expect(
        failedPost({ ...providerHeaders, 'X-LLM-Provider-Error-Code': value }).pending,
      ).rejects.toHaveProperty('diagnostic', {
        httpStatus: 502,
        errorCode: 'LLM_PROVIDER_UNAVAILABLE',
        phase: 'headers',
        reason: 'http_error',
        providerStatus: 400,
        providerErrorParam: 'response_format',
      });
      await expect(
        failedPost({ ...providerHeaders, 'X-LLM-Provider-Error-Param': value }).pending,
      ).rejects.toHaveProperty('diagnostic', {
        httpStatus: 502,
        errorCode: 'LLM_PROVIDER_UNAVAILABLE',
        phase: 'headers',
        reason: 'http_error',
        providerStatus: 400,
        providerErrorCode: 'invalid_json_schema',
      });
    }
    const { pending } = failedPost({
      'X-LLM-Failure-Phase': 'headers',
      'X-LLM-Failure-Reason': 'http_error',
      'X-LLM-Provider-Status': '400',
    });
    await expect(pending).rejects.toHaveProperty('diagnostic', {
      httpStatus: 502,
      errorCode: 'LLM_PROVIDER_UNAVAILABLE',
      phase: 'headers',
      reason: 'http_error',
      providerStatus: 400,
    });
  });

  it.each([
    ['content', 'invalid_content'],
    ['headers', 'invalid_type'],
    ['unknown', 'http_error'],
    ['', ''],
  ])('ignores upstream fields outside headers/http_error (%s/%s)', async (phase, reason) => {
    const { pending } = failedPost({
      ...providerHeaders,
      'X-LLM-Failure-Phase': phase,
      'X-LLM-Failure-Reason': reason,
    });
    const expected = {
      httpStatus: 502,
      errorCode: 'LLM_PROVIDER_UNAVAILABLE',
      ...(phase && phase !== 'unknown' ? { phase, reason } : {}),
    };
    await expect(pending).rejects.toHaveProperty('diagnostic', expected);
  });

  it('retains safe upstream fields even when failed POST JSON is malformed', async () => {
    const { pending } = failedPost(providerHeaders, '{');
    await expect(pending).rejects.toMatchObject({ code: 'INVALID', httpStatus: 502 });
    await expect(pending).rejects.toHaveProperty('diagnostic', headerDiagnostic);
  });

  it('does not promote body-forged provider diagnostics or arbitrary provider text', async () => {
    const body = JSON.stringify({
      errorCode: 'LLM_PROVIDER_UNAVAILABLE',
      ...headerDiagnostic,
      message: 'private-provider-text',
    });
    const { pending } = failedPost({}, body);
    await expect(pending).rejects.toHaveProperty('diagnostic', {
      httpStatus: 502,
      errorCode: 'LLM_PROVIDER_UNAVAILABLE',
    });
    const error = await pending.catch((value: SummaryError) => value);
    expect(JSON.stringify(error)).not.toContain('private-provider-text');
  });

  it.each(['context', 'existing'] as const)(
    'never retains generation diagnostics on failed %s GET',
    async (method) => {
      const response = new Response(JSON.stringify({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }), {
        status: 502,
        headers: providerHeaders,
      });
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
      const client = createSummaryClient(scanSession(), fetcher);
      const pending =
        method === 'context' ? client.context(scanId, signal()) : client.existing(context, signal());
      await expect(pending).rejects.toMatchObject({ code: 'LLM_PROVIDER_UNAVAILABLE', httpStatus: 502 });
      await expect(pending).rejects.not.toHaveProperty('diagnostic', expect.anything());
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(fetcher.mock.calls[0][1]?.method).toBe('GET');
    },
  );

  it('ignores provider error headers on successful POST replies', async () => {
    const response = json(reply);
    for (const [key, value] of Object.entries(providerHeaders)) {
      response.headers.set(key, value);
    }
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
    expect(await createSummaryClient(scanSession(), fetcher).summary(context, signal(), 'explicit')).toEqual(
      reply,
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('revalidates copied constructor diagnostics rather than trusting widened objects', () => {
    const error = new SummaryError('LLM_PROVIDER_UNAVAILABLE', 502, {
      ...providerDiagnostic,
      providerErrorCode: 'private-provider-text',
      providerErrorParam: 'messages[0].content',
    } as unknown as SummaryFailureDiagnostic);
    expect(error.diagnostic).toEqual({
      httpStatus: 502,
      errorCode: 'LLM_PROVIDER_UNAVAILABLE',
      phase: 'headers',
      reason: 'http_error',
      providerStatus: 400,
    });
    const wrongPhase = new SummaryError('LLM_PROVIDER_UNAVAILABLE', 502, {
      ...providerDiagnostic,
      phase: 'content',
      reason: 'invalid_content',
    } as SummaryFailureDiagnostic);
    expect(wrongPhase.diagnostic).toEqual({
      httpStatus: 502,
      errorCode: 'LLM_PROVIDER_UNAVAILABLE',
      phase: 'content',
      reason: 'invalid_content',
    });
  });

  it('preserves the provider error code and exact safe diagnostic from a failed POST', async () => {
    const response = json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 502);
    response.headers.set('X-LLM-Failure-Phase', 'headers');
    response.headers.set('X-LLM-Failure-Reason', 'http_error');
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
    const pending = createSummaryClient(scanSession(), fetcher).summary(context, signal(), 'explicit');

    await expect(pending).rejects.toBeInstanceOf(SummaryError);
    await expect(pending).rejects.toMatchObject({ code: 'LLM_PROVIDER_UNAVAILABLE', httpStatus: 502 });
    await expect(pending).rejects.toHaveProperty('diagnostic', {
      httpStatus: 502,
      errorCode: 'LLM_PROVIDER_UNAVAILABLE',
      phase: 'headers',
      reason: 'http_error',
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0]).toBe(`/api/v1/browser/scans/${scanId}/llm/summary`);
    expect(fetcher.mock.calls[0][1]?.method).toBe('POST');
  });

  it('keeps HTTP status and safe diagnostics on SummaryError even when the failed POST JSON is malformed', async () => {
    const response = new Response('{', {
      status: 502,
      headers: {
        'Content-Type': 'application/json',
        'X-LLM-Failure-Phase': 'headers',
        'X-LLM-Failure-Reason': 'http_error',
      },
    });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
    const pending = createSummaryClient(scanSession(), fetcher).summary(context, signal(), 'explicit');

    await expect(pending).rejects.toBeInstanceOf(SummaryError);
    await expect(pending).rejects.toMatchObject({ httpStatus: 502 });
    await expect(pending).rejects.toHaveProperty('diagnostic', {
      httpStatus: 502,
      phase: 'headers',
      reason: 'http_error',
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]?.method).toBe('POST');
  });

  it('omits unknown and oversized failure header values instead of retaining arbitrary provider text', async () => {
    for (const value of ['unknown_provider_detail', 'x'.repeat(4096)]) {
      const response = json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 502);
      response.headers.set('X-LLM-Failure-Phase', value);
      response.headers.set('X-LLM-Failure-Reason', value);
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
      const pending = createSummaryClient(scanSession(), fetcher).summary(context, signal(), 'explicit');

      await expect(pending).rejects.toBeInstanceOf(SummaryError);
      await expect(pending).rejects.toMatchObject({ code: 'LLM_PROVIDER_UNAVAILABLE', httpStatus: 502 });
      await expect(pending).rejects.toHaveProperty('diagnostic', {
        httpStatus: 502,
        errorCode: 'LLM_PROVIDER_UNAVAILABLE',
      });
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(fetcher.mock.calls[0][1]?.method).toBe('POST');
    }
  });

  it('rejects a late failed POST as SESSION without leaking its diagnostic after an owner switch', async () => {
    let finish!: (response: Response) => void;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = createSummaryClient(scanSession(), fetcher).summary(context, signal(), 'explicit');
    const rejected = expect(pending).rejects.toMatchObject({ code: 'SESSION' });
    const noDiagnostic = expect(pending).rejects.not.toHaveProperty('diagnostic', expect.anything());
    const requestSignal = fetcher.mock.calls[0][1]?.signal;
    transitionScanSession('another-owner', queryClient, true);
    expect(requestSignal?.aborted).toBe(true);
    await rejected;
    await noDiagnostic;

    const late = json({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }, 502);
    late.headers.set('X-LLM-Failure-Phase', 'headers');
    late.headers.set('X-LLM-Failure-Reason', 'http_error');
    late.headers.set('X-LLM-Provider-Status', '400');
    late.headers.set('X-LLM-Provider-Error-Code', 'unsupported_parameter');
    late.headers.set('X-LLM-Provider-Error-Param', 'reasoning_effort');
    const cancel = vi.spyOn(late.body!, 'cancel');
    finish(late);
    await vi.waitFor(() => expect(cancel).toHaveBeenCalled());
    await expect(pending).rejects.not.toHaveProperty('diagnostic', expect.anything());
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]?.method).toBe('POST');
  });
});

describe('legacy owner summary capabilities and unsupported report contract', () => {
  const disabled = { ...context, enabled: false, policyVersion: null, disclosure: null };
  it.each([true, false, undefined])(
    'accepts optional boolean summaryResultRead=%s without requiring public metadata',
    (capability) => {
      const value = { ...context, ...(capability === undefined ? {} : { summaryResultRead: capability }) };
      expect(summaryContextSchema.parse(value)).toEqual(value);
      expect(value).not.toHaveProperty('findingCount');
    },
  );
  it('accepts only the exact unavailable reason with disabled/null policy/disclosure and no read capability', async () => {
    const value = {
      ...disabled,
      summaryResultRead: false,
      unavailableReason: 'LLM_SUMMARY_UNSUPPORTED_REPORT',
    };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(value));
    expect(await createSummaryClient(scanSession(), fetcher).context(scanId, signal())).toEqual(value);
    expect(summaryContextSchema.parse({ ...disabled, unavailableReason: value.unavailableReason })).toEqual({
      ...disabled,
      unavailableReason: value.unavailableReason,
    });
  });
  it.each([
    { ...context, unavailableReason: 'LLM_SUMMARY_UNSUPPORTED_REPORT' },
    {
      ...disabled,
      policyVersion: context.policyVersion,
      unavailableReason: 'LLM_SUMMARY_UNSUPPORTED_REPORT',
    },
    { ...disabled, disclosure: context.disclosure, unavailableReason: 'LLM_SUMMARY_UNSUPPORTED_REPORT' },
    { ...disabled, summaryResultRead: true, unavailableReason: 'LLM_SUMMARY_UNSUPPORTED_REPORT' },
    { ...disabled, unavailableReason: 'unsupported' },
    { ...disabled, unavailableReason: null },
    { ...disabled, unavailableReason: 'LLM_SUMMARY_UNSUPPORTED_REPORT_EXTRA' },
    { ...context, summaryResultRead: 'true' },
    { ...context, summaryResultRead: 1 },
  ])('rejects malformed capability/reason combinations %j', (value) => {
    expect(summaryContextSchema.safeParse(value).success).toBe(false);
  });
  it('unsupported generation is refused locally while configuration failure keeps its neutral distinct message', async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(
      createSummaryClient(scanSession(), fetcher).summary(
        { ...disabled, unavailableReason: 'LLM_SUMMARY_UNSUPPORTED_REPORT' },
        signal(),
        'explicit',
      ),
    ).rejects.toMatchObject({ code: 'LLM_SUMMARY_UNSUPPORTED_REPORT' });
    expect(fetcher).not.toHaveBeenCalled();
    expect(summaryErrorMessage(new SummaryError('LLM_SUMMARY_UNSUPPORTED_REPORT'))).toBe(
      'ИИ-разбор недоступен для этого формата. Откройте «Находки и исправления».',
    );
    expect(summaryErrorMessage(new SummaryError('LLM_CONFIGURATION_UNAVAILABLE'))).toBe(
      'ИИ-разбор не настроен. Обратитесь к оператору.',
    );
  });
});

describe('exact summary disclosure decoding', () => {
  it('preserves the complete allowed disclosure and price DTO', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(context));
    expect(await createSummaryClient(scanSession(), fetcher).context(scanId, signal())).toEqual(context);
  });

  it.each([
    { ...context.disclosure!, widenedEgress: 'raw report content' },
    { ...context.disclosure!, futureProviderRouting: true },
    { ...openRouterDisclosure, maxPrice: { ...openRouterDisclosure.maxPrice, futureFee: 0 } },
  ])('rejects rather than strips unknown disclosure or maxPrice keys', async (disclosure) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ ...context, disclosure }));
    await expect(createSummaryClient(scanSession(), fetcher).context(scanId, signal())).rejects.toMatchObject(
      { name: 'ZodError' },
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]?.method).toBe('GET');
  });
});
