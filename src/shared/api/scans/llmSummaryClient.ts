import type { scanSession } from '@/shared/api/auth/scanSession';
import { currentLlmSession, startLlmRequest } from './llmRequest';
import { BROWSER_SCANS_PATH } from './scanTransport';
import { decodeJsonChunks } from './responseBytes';
import {
  summaryContextSchema,
  summaryReplySchema,
  matchesSummaryTuple,
  type SummaryContext,
  type SummaryReply,
  type SummaryIntent,
} from './llmSummaryContract';
import { SummaryError, summaryHttpError, summaryDiagnosticFromHeaders } from './llmSummaryErrors';

export {
  summaryContextSchema,
  summaryReplySchema,
  matchesSummaryTuple,
  contextFence,
  type SummaryContext,
  type SummaryReply,
  type SummaryIntent,
} from './llmSummaryContract';
export { SummaryError };
export {
  summaryErrorMessage,
  isUnsupportedSummaryReport,
  type SummaryFailureDiagnostic,
} from './llmSummaryErrors';
export { collectSummarySources, verifiedSummarySources, type SummarySource } from './llmSummarySources';

export type SummaryClient = Omit<ReturnType<typeof createSummaryClient>, 'existing'> & {
  existing?: ReturnType<typeof createSummaryClient>['existing'];
};

function parseSummaryReply(value: unknown, context: SummaryContext): SummaryReply {
  const reply = summaryReplySchema.parse(value);

  if (!matchesSummaryTuple(reply, context)) {
    throw new SummaryError('STALE');
  }

  return reply;
}

export function createSummaryClient(session: ReturnType<typeof scanSession>, fetcher: typeof fetch = fetch) {
  const current = () => currentLlmSession(session);

  async function request(
    scanId: string,
    endpoint: 'context' | 'summary',
    signal: AbortSignal,
    body?: object,
  ): Promise<unknown> {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(scanId)) {
      throw new SummaryError('INVALID');
    }

    if (!current()) {
      throw new SummaryError('SESSION');
    }

    const controller = startLlmRequest(
      signal,
      body ? 105_000 : 35_000,
      (timedOut) => new SummaryError(!current() ? 'SESSION' : timedOut ? 'TIMEOUT' : 'ABORTED'),
    );
    const operation = async () => {
      if (controller.signal.aborted) {
        throw new SummaryError('ABORTED');
      }

      const response = await fetcher(`${BROWSER_SCANS_PATH}/${scanId}/llm/${endpoint}`, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
      });

      if (!current() || controller.signal.aborted) {
        void response.body?.cancel().catch(() => {});
        throw new SummaryError('SESSION');
      }

      const diagnostic =
        !response.ok && endpoint === 'summary' && body ? summaryDiagnosticFromHeaders(response) : undefined;

      let value: unknown;
      try {
        const reader = response.body?.getReader();

        if (!reader) {
          throw new SummaryError('INVALID');
        }

        const cancelReader = () => {
          void reader.cancel().catch(() => {});
        };
        controller.signal.addEventListener('abort', cancelReader, { once: true });
        const chunks: Uint8Array[] = [];
        let size = 0;
        try {
          while (true) {
            const part = await reader.read();

            if (controller.signal.aborted) {
              throw new SummaryError('ABORTED');
            }

            if (part.done) {
              break;
            }

            size += part.value.byteLength;

            if (size > 65_536) {
              throw new SummaryError('INVALID');
            }

            chunks.push(part.value);
          }
        } finally {
          controller.signal.removeEventListener('abort', cancelReader);
          cancelReader();
          reader.releaseLock();
        }
        value = decodeJsonChunks(chunks, size);
      } catch (error) {
        if (diagnostic && current() && !controller.signal.aborted) {
          throw new SummaryError('INVALID', response.status, diagnostic);
        }

        throw error;
      }

      if (!current() || controller.signal.aborted) {
        throw new SummaryError('SESSION');
      }

      if (!response.ok) {
        throw summaryHttpError(value, response.status, diagnostic);
      }

      return value;
    };
    try {
      return await Promise.race([operation(), controller.stopped]);
    } finally {
      controller.dispose();
    }
  }

  return {
    current,
    async context(scanId: string, signal: AbortSignal) {
      const context = summaryContextSchema.parse(await request(scanId, 'context', signal));

      if (context.scanId !== scanId) {
        throw new SummaryError('STALE');
      }

      return context;
    },
    async existing(context: SummaryContext, signal: AbortSignal): Promise<SummaryReply | null> {
      let value: unknown;
      try {
        value = await request(context.scanId, 'summary', signal);
      } catch (error) {
        if (
          error instanceof SummaryError &&
          error.code === 'LLM_SUMMARY_MISSING' &&
          error.httpStatus === 404
        ) {
          return null;
        }

        throw error;
      }

      return parseSummaryReply(value, context);
    },
    async summary(context: SummaryContext, signal: AbortSignal, intent: SummaryIntent) {
      if (intent !== 'automatic' && intent !== 'explicit') {
        throw new SummaryError('INVALID_INTENT');
      }

      if (context.unavailableReason === 'LLM_SUMMARY_UNSUPPORTED_REPORT') {
        throw new SummaryError(context.unavailableReason);
      }

      if (!context.enabled || !context.policyVersion) {
        throw new SummaryError('LLM_CONFIGURATION_UNAVAILABLE');
      }

      const value = await request(context.scanId, 'summary', signal, {
        reportVersion: context.reportVersion,
        consent: { accepted: true, policyVersion: context.policyVersion },
        // Both pre-intent and current durable public APIs emit this field. It selects
        // the request shape, not support for the opt-out check. Never retry unmarked.
        ...(context.summaryResultRead !== undefined ? { intent } : {}),
      });

      return parseSummaryReply(value, context);
    },
  };
}
