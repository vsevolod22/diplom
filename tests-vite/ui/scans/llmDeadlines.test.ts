import { readFileSync } from 'node:fs';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { createSummaryClient, type SummaryContext } from '@/shared/api/scans/llmSummaryClient';
import { createChatClient } from '@/shared/api/scans/llmChatClient';
import { createAdvisoryTranslationClient } from '@/shared/api/scans/advisoryTranslationClient';
import { binding, chatApi, context, json } from './llmChatFixtures';
import { contextFor, finding, translationApi } from './advisoryTranslationFixtures';

beforeEach(() => {
  transitionScanSession('deadline-owner', new QueryClient(), true);
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

const summaryReply = {
  ...binding,
  hypotheses: [{ kind: 'hypothesis', text: 'Проверьте находку', citations: ['secret-0-1'] }],
  scannerFacts: [{ findingId: 'secret-0-1', check: 'secret', severity: 'UNKNOWN' }],
};
const generations = [
  {
    name: 'summary',
    start: (fetcher: typeof fetch, signal: AbortSignal) =>
      createSummaryClient(scanSession(), fetcher).summary(
        context as unknown as SummaryContext,
        signal,
        'explicit',
      ),
    responder: () => vi.fn<typeof fetch>(async () => json(summaryReply)),
  },
  {
    name: 'chat',
    start: (fetcher: typeof fetch, signal: AbortSignal) =>
      createChatClient(scanSession(), fetcher).chat(context, 'Что проверить?', crypto.randomUUID(), signal),
    responder: () => chatApi().fetcher,
  },
  {
    name: 'translation',
    start: (fetcher: typeof fetch, signal: AbortSignal) => {
      const accepted = contextFor();

      return createAdvisoryTranslationClient(scanSession(), fetcher).translate(
        accepted,
        { accepted: true, policyVersion: accepted.policyVersion! },
        'automatic',
        signal,
      );
    },
    responder: () => translationApi().fetcher,
  },
];

for (const generation of generations) {
  it(`${generation.name} accepts a validated response after 90 seconds without another POST`, async () => {
    const respond = generation.responder();
    const fetcher = vi.fn<typeof fetch>(
      (input, init) => new Promise((resolve) => setTimeout(() => resolve(respond(input, init)), 90_001)),
    );
    const settled = vi.fn();
    const pending = generation.start(fetcher, new AbortController().signal).then(settled);
    await vi.advanceTimersByTimeAsync(45_001);
    expect(settled).not.toHaveBeenCalled();
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(45_000);
    await pending;
    expect(settled).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]?.method).toBe('POST');
    await vi.advanceTimersByTimeAsync(120_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each(['fetch', 'body'] as const)(
    `${generation.name} bounds a stalled %s at exactly 105 seconds`,
    async (phase) => {
      const cancel = vi.fn();
      const fetcher = vi.fn<typeof fetch>(() =>
        phase === 'fetch'
          ? new Promise(() => {})
          : Promise.resolve(
              new Response(new ReadableStream<Uint8Array>({ cancel }), {
                headers: {
                  'Content-Type': generation.name === 'chat' ? 'application/x-ndjson' : 'application/json',
                },
              }),
            ),
      );
      const rejected = expect(generation.start(fetcher, new AbortController().signal)).rejects.toMatchObject({
        code: 'TIMEOUT',
      });
      await vi.advanceTimersByTimeAsync(104_999);
      expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await rejected;
      expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);

      if (phase === 'body') {
        expect(cancel).toHaveBeenCalledTimes(1);
      }

      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );
}

it.each([
  'summary context',
  'saved summary',
  'chat context',
  'chat decision',
  'translation context',
  'readiness',
])('%s retains its short non-generation deadline', async (kind) => {
  const fetcher = vi.fn<typeof fetch>(() => new Promise(() => {}));
  const signal = new AbortController().signal;
  const summary = createSummaryClient(scanSession(), fetcher);
  const chat = createChatClient(scanSession(), fetcher);
  const translation = createAdvisoryTranslationClient(scanSession(), fetcher);
  const pending =
    kind === 'summary context'
      ? summary.context(binding.scanId, signal)
      : kind === 'saved summary'
        ? summary.existing(context as unknown as SummaryContext, signal)
        : kind === 'chat context'
          ? chat.context(binding.scanId, signal)
          : kind === 'chat decision'
            ? chat.decision(context, 'Проверить конфигурацию', [], crypto.randomUUID(), signal)
            : kind === 'readiness'
              ? translation.readiness(binding.scanId, signal)
              : translation.context(
                  binding.scanId,
                  { findingId: finding.findingId, assessmentIndex: 0 },
                  signal,
                );
  const rejected = expect(pending).rejects.toMatchObject({ code: 'TIMEOUT' });
  const timeout = kind.includes('summary') ? 35_000 : 40_000;
  await vi.advanceTimersByTimeAsync(timeout - 1);
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await rejected;
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('extends only the four public generation proxy locations and keeps both chat deliveries at five seconds', () => {
  const config = readFileSync('server/deploy/public-stand.nginx.conf', 'utf8');
  const generationLocations = config.match(
    /location[^\n]+\/llm\/(?:chat|summary|translation)\$" \{[\s\S]*?\n {8}\}/g,
  );
  expect(generationLocations).toHaveLength(4);
  for (const location of generationLocations!) {
    expect(location).toContain('proxy_read_timeout 100s;');
  }
  expect(config.match(/proxy_read_timeout 100s;/g)).toHaveLength(4);
  const chats = generationLocations!.filter((location) => location.includes('/llm/chat$'));
  expect(chats).toHaveLength(2);
  for (const chat of chats) {
    expect(chat).toMatch(/\n +send_timeout 5s;/);
  }
  expect(config).toMatch(/\/llm\/translation\/context\$[\s\S]*?proxy_read_timeout 15s;/);
  expect(config).toMatch(/\/llm\/\(\?:context\|usage\|readiness\)\$[\s\S]*?proxy_read_timeout 15s;/);
});
