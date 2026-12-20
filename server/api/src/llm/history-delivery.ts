import { NotAcceptableException, ServiceUnavailableException } from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import {
  HISTORY,
  bytes,
  cleanText,
  isId,
  type ChatReply,
  type ReportBinding,
  type Source,
  type Turn,
} from './history-contract.js';
import { safeHistoryFinding } from './history-sources.js';
import { chatSourcesWithinBudget } from './chat-source-budget.js';
import { exact } from './response.js';
import { safeProviderFailure, type ProviderFailureResponse } from './openrouter-provider.js';
import { diagnosticHeaders } from './provider-diagnostic.js';
import { githubAttemptUsageHeaders } from './github-attempt-usage.js';
import { CEILINGS, PUBLIC_FREE_OUTPUT_TOKENS } from './policy.js';

export const DELIVERY = Object.freeze({
  lineBytes: 8192,
  totalBytes: 196608,
  frames: 52,
  deltaBytes: 1024,
  timeoutMs: 5000,
});
import { validChatReceipt, type ChatReceipt as BrowserChatReceipt } from './provider-browser-contract.js';
// Encoder input retains the legacy numeric field so malformed receipts are
// rejected at runtime too. The validated browser contract is the strict union.
export type ChatReceipt = Omit<BrowserChatReceipt, 'costMicros'> & { costMicros: number };
type Binding = ReportBinding & { epoch: string; revision: number; mutationId: string; turnId: string };
// Constructed after an exact admitted attempt's durable terminal history transition; usage requires its successful observation.
export type ChatDelivery = Binding &
  (
    | { outcome: 'completed'; reply: ChatReply; usage: ChatReceipt }
    | { outcome: 'failed'; usage: Readonly<ChatReceipt>; failure?: ProviderFailureResponse }
    | { outcome: 'failed'; receipt: 'unavailable'; failure?: ProviderFailureResponse }
    | { outcome: 'duplicate'; state: Turn['state'] }
  );
export type DeliveryResult = {
  delivery: ChatDelivery;
  outputTokens?: number;
  write(action: () => void): void;
  release(): void;
};
const unavailable = () => new ServiceUnavailableException({ errorCode: 'LLM_UNAVAILABLE' });
const count = (value: number) => Number.isSafeInteger(value) && value >= 0;
const same = (a: ReportBinding, b: ReportBinding) =>
  ['scanId', 'digest', 'platform', 'reportVersion'].every(
    (k) => a[k as keyof ReportBinding] === b[k as keyof ReportBinding],
  );

export function chatRepresentation(accept: string | undefined): 'json' | 'ndjson' {
  if (accept === 'application/x-ndjson') {
    return 'ndjson';
  }

  if (accept === undefined || accept === '*/*' || accept === 'application/json') {
    return 'json';
  }

  throw new NotAcceptableException({ errorCode: 'LLM_INVALID_REQUEST' });
}
export function encodeDelivery(value: ChatDelivery, outputTokens: number = CEILINGS.outputTokens) {
  // Server-local policy metadata, never a client field or part of the wire.
  if (!Number.isSafeInteger(outputTokens) || outputTokens < 1 || outputTokens > PUBLIC_FREE_OUTPUT_TOKENS) {
    throw unavailable();
  }

  if (
    !isId(value.scanId) ||
    !isId(value.epoch) ||
    !isId(value.mutationId) ||
    !isId(value.turnId) ||
    !count(value.revision) ||
    !/^sha256:[a-f0-9]{64}$/.test(value.digest) ||
    !/^[a-f0-9]{64}$/.test(value.reportVersion) ||
    (value.platform !== 'linux/amd64' && value.platform !== 'source')
  ) {
    throw unavailable();
  }

  const failure =
    value.outcome === 'failed' && value.failure !== undefined
      ? safeProviderFailure(value.failure)
      : undefined;

  if (
    value.outcome === 'failed' &&
    value.failure !== undefined &&
    (!failure || !exact(value.failure, ['errorCode', 'providerFailure']))
  ) {
    throw unavailable();
  }

  const errorPayload = failure ?? { errorCode: 'LLM_UNAVAILABLE' };
  const common = {
    v: 1,
    deliveryMode: 'validated-completed-reply',
    nativeProviderStream: false,
    scanId: value.scanId,
    digest: value.digest,
    platform: value.platform,
    reportVersion: value.reportVersion,
    epoch: value.epoch,
    revision: value.revision,
    mutationId: value.mutationId,
    turnId: value.turnId,
  };
  const line = (seq: number, type: string, payload: object) => {
    const encoded = JSON.stringify({ ...common, type, seq, ...payload }) + '\n';

    if (Buffer.byteLength(encoded) > DELIVERY.lineBytes) {
      throw unavailable();
    }

    return encoded;
  };
  const lines: string[] = [];
  const add = (type: string, payload: object) => lines.push(line(lines.length, type, payload));

  if (value.outcome === 'duplicate') {
    if (!['pending', 'completed', 'failed', 'cancelled', 'interrupted'].includes(value.state)) {
      throw unavailable();
    }

    add('done', { outcome: 'duplicate', state: value.state });
  } else if (value.outcome === 'failed' && 'receipt' in value) {
    if (
      value.receipt !== 'unavailable' ||
      !exact(value, [
        'scanId',
        'digest',
        'platform',
        'reportVersion',
        'epoch',
        'revision',
        'mutationId',
        'turnId',
        'outcome',
        'receipt',
        ...(failure ? ['failure'] : []),
      ])
    ) {
      throw unavailable();
    }

    add('error', { ...errorPayload, receipt: 'unavailable' });
  } else {
    const { usage } = value;

    if (!validChatReceipt(usage, outputTokens)) {
      throw unavailable();
    }

    if (value.outcome === 'failed') {
      if (
        !exact(value, [
          'scanId',
          'digest',
          'platform',
          'reportVersion',
          'epoch',
          'revision',
          'mutationId',
          'turnId',
          'outcome',
          'usage',
          ...(failure ? ['failure'] : []),
        ])
      ) {
        throw unavailable();
      }

      add('usage', { usage });
      add('error', { ...errorPayload, receipt: 'accepted' });
    } else {
      const { reply } = value;

      if (
        !exact(reply, ['scanId', 'digest', 'platform', 'reportVersion', 'kind', 'text', 'sources']) ||
        reply.kind !== 'hypothesis' ||
        !same(reply, value) ||
        !Array.isArray(reply.sources) ||
        !reply.sources.length ||
        !chatSourcesWithinBudget(reply.sources) ||
        new Set(reply.sources.map((s) => s.finding.findingId)).size !== reply.sources.length ||
        reply.sources.some(
          (s) =>
            !exact(s, ['scanId', 'digest', 'platform', 'reportVersion', 'finding']) ||
            !same(s, value) ||
            bytes(s) > HISTORY.citationBytes ||
            !safeHistoryFinding(s.finding),
        ) ||
        bytes({ ...reply, usage }) > HISTORY.completionReserve
      ) {
        throw unavailable();
      }

      cleanText(reply.text, HISTORY.replyBytes);
      add('usage', { usage });
      reply.sources.forEach((source: Source, index: number) => add('citation', { index, source }));
      let chunk = '',
        size = 0,
        index = 0;
      for (const char of reply.text) {
        const n = Buffer.byteLength(char);

        if (size + n > DELIVERY.deltaBytes) {
          add('delta', { index: index++, text: chunk });
          chunk = '';
          size = 0;
        }

        chunk += char;
        size += n;
      }

      if (chunk) {
        add('delta', { index: index++, text: chunk });
      }

      add('done', {
        outcome: 'completed',
        kind: 'hypothesis',
        textBytes: Buffer.byteLength(reply.text),
        citationCount: reply.sources.length,
        deltaCount: index,
      });
    }
  }

  // Reserve room for a bounded terminal error if a pre-terminal write fails.
  const error = (seq: number) =>
    line(seq, 'error', {
      ...errorPayload,
      receipt: 'usage' in value ? 'accepted' : 'unavailable',
    });
  const size = lines.reduce((n, s) => n + Buffer.byteLength(s), 0);

  if (
    lines.length + 1 > DELIVERY.frames ||
    size + Buffer.byteLength(error(lines.length)) > DELIVERY.totalBytes
  ) {
    throw unavailable();
  }

  return { lines: Object.freeze(lines), error };
}

// Completed replies are already durably committed. Their finite NDJSON document
// needs one guarded publication, not a database round-trip for every small frame.
export async function writeCompletedDelivery(
  result: DeliveryResult,
  response: ServerResponse,
  signal: AbortSignal,
) {
  if (result.delivery.outcome !== 'completed') {
    return writeDelivery(result, response, signal);
  }

  let started = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finished!: () => void;
  let failed!: () => void;
  let aborted!: () => void;
  const deadline = Date.now() + DELIVERY.timeoutMs;
  try {
    const wire = encodeDelivery(result.delivery, result.outputTokens).lines.join('');
    const completion = new Promise<void>((resolve, reject) => {
      finished = resolve;
      failed = () => reject(unavailable());
      aborted = failed;
    });
    void completion.catch(() => {});
    response.once('finish', finished);
    response.once('error', failed);
    response.once('close', failed);
    signal.addEventListener('abort', aborted, { once: true });
    timer = setTimeout(failed, Math.max(1, deadline - Date.now()));
    result.write(() => {
      if (signal.aborted || response.destroyed || Date.now() >= deadline) {
        throw unavailable();
      }

      response.writeHead(200, {
        'content-type': 'application/x-ndjson; charset=utf-8',
        'cache-control': 'no-store, no-transform',
        'x-content-type-options': 'nosniff',
      });
      started = true;
      response.end(wire);
    });
    await completion;
  } catch (error) {
    if (!started) {
      throw error;
    }

    response.destroy();
  } finally {
    if (timer) {
      clearTimeout(timer);
    }

    if (finished) {
      response.off('finish', finished);
    }

    if (failed) {
      response.off('error', failed);
      response.off('close', failed);
    }

    if (aborted) {
      signal.removeEventListener('abort', aborted);
    }

    result.release();
  }
}

export async function writeDelivery(result: DeliveryResult, response: ServerResponse, signal: AbortSignal) {
  let started = false,
    terminal = false,
    seq = 0;
  let plan: ReturnType<typeof encodeDelivery> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop!: (reason: Error) => void;
  const deadline = Date.now() + DELIVERY.timeoutMs;
  const stopped = new Promise<never>((_, reject) => {
    stop = reject;
  });
  // Also observe rejection while synchronous preflight/guard code is running.
  void stopped.catch(() => {});
  const abort = () => stop(unavailable()),
    closed = () => {
      if (!response.writableFinished) {
        abort();
      }
    };
  const failed = () => stop(unavailable());
  signal.addEventListener('abort', abort, { once: true });
  response.on('close', closed);
  response.on('error', failed);
  const live = () => {
    if (signal.aborted || response.destroyed || Date.now() >= deadline) {
      throw unavailable();
    }
  };
  const wait = async (event: 'drain' | 'finish') => {
    let ready!: () => void;
    const next = new Promise<void>((resolve) => {
      ready = resolve;
      response.once(event, ready);
    });
    try {
      await Promise.race([next, stopped]);

      if (event === 'drain') {
        live();
      }
    } finally {
      response.off(event, ready);
    }
  };
  try {
    plan = encodeDelivery(result.delivery, result.outputTokens);
    live();
    timer = setTimeout(abort, Math.max(1, deadline - Date.now()));
    result.write(live);
    for (const line of plan.lines) {
      let drained = false;
      result.write(() => {
        live();

        // writeHead stages headers even before any bytes reach the socket. Keep it
        // with the first frame so an intervening guard/deadline failure stays header-free.
        if (!started) {
          response.writeHead(200, {
            'content-type': 'application/x-ndjson; charset=utf-8',
            'cache-control': 'no-store, no-transform',
            'x-content-type-options': 'nosniff',
            ...(result.delivery.outcome === 'failed'
              ? { ...diagnosticHeaders(result.delivery), ...githubAttemptUsageHeaders(result.delivery) }
              : {}),
          });
          started = true;
        }

        drained = response.write(line);
      });
      seq++;
      terminal = seq === plan.lines.length;

      if (!drained) {
        await wait('drain');
      }
    }
    // Register finish before end, including for synchronous synthetic sockets.
    const finished = wait('finish');
    try {
      result.write(() => {
        live();
        response.end();
      });
      await finished;
    } catch (error) {
      stop(unavailable());
      await finished.catch(() => {});
      throw error;
    }
  } catch (error) {
    if (!started) {
      throw error;
    }

    let recovered = false;

    // Without a delivered usage frame the client cannot validate an accepted receipt: close, never invent one.
    if (!terminal && seq > 0 && !signal.aborted && !response.destroyed && Date.now() < deadline) {
      const finished = wait('finish');
      try {
        const line = plan!.error(seq);
        result.write(() => {
          live();
          response.end(line);
        });
        await finished;
        recovered = true;
      } catch {
        stop(unavailable());
        await finished.catch(() => {}); /* Never disclose a stale error/receipt. */
      }
    }

    if (!recovered) {
      response.destroy();
    }
  } finally {
    if (timer) {
      clearTimeout(timer);
    }

    signal.removeEventListener('abort', abort);
    response.off('close', closed);
    response.off('error', failed);
    result.release();
  }
}
