import { z } from 'zod';
import { scanSession } from '@/shared/api/auth/scanSession';
import { BROWSER_SCANS_PATH } from './scanTransport';
import { usageSchema } from './llmUsageClient';
import { currentLlmSession, startLlmRequest } from './llmRequest';
import { ChatError } from './llmChatErrors';
import { checkChatResponse, createChatDecoder, type ChatFraming } from './llmChatResponse';
import {
  CHAT_DELIVERY,
  chatBindingSchema,
  chatConsentInputSchema,
  chatContextSchema,
  chatHistorySchema,
  chatReadinessSchema,
  chatResultSchema,
  chatReceiptMatchesProvider,
  duplicateSchema,
  sameChatBinding,
  validChatText,
  validChatQuestion,
  type ChatBinding,
  type ChatContext,
} from './llmChatContract';
import { serializedBytes } from './vulnAdvisory';

export { ChatError, chatErrorMessage } from './llmChatErrors';

export function allowsLegacyChat() {
  const location = globalThis.location;

  if (!location) {
    return false;
  }

  if (location.origin === 'http://127.0.0.1:8080') {
    return true;
  }

  // Vite's loopback fixture servers opt in with mode: 'test'; built apps never use this path.
  return (
    import.meta.env?.DEV === true &&
    import.meta.env.MODE === 'test' &&
    location.protocol === 'http:' &&
    ['127.0.0.1', 'localhost'].includes(location.hostname) &&
    location.port !== '8081'
  );
}

export function createChatClient(
  session = scanSession(),
  fetcher: typeof fetch = fetch,
  basePath = BROWSER_SCANS_PATH,
) {
  const current = () => currentLlmSession(session);

  async function request(
    scanId: string,
    endpoint: string,
    limit: number,
    signal: AbortSignal,
    body?: object,
    framing?: ChatFraming,
  ): Promise<unknown> {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(scanId)) {
      throw new ChatError('INVALID');
    }

    if (!current()) {
      throw new ChatError('SESSION');
    }

    if (body && serializedBytes(body) > 8192) {
      throw new ChatError('INPUT');
    }

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const timeoutMs = body && endpoint === 'chat' ? 105_000 : 40_000;
    const controller = startLlmRequest(signal, timeoutMs, (timedOut) => {
      void reader?.cancel().catch(() => {});

      return new ChatError(!current() ? 'SESSION' : timedOut ? 'TIMEOUT' : 'ABORTED');
    });
    // Only transport failures qualify for recovery from independent history.
    // Never treat rejected bindings, malformed frames or invalid receipts as a network error.
    const networkFailure = (error: unknown): never => {
      if (!current()) {
        throw new ChatError('SESSION');
      }

      if (controller.signal.aborted) {
        throw new ChatError(controller.timedOut ? 'TIMEOUT' : 'ABORTED');
      }

      if (framing && error instanceof TypeError) {
        throw new ChatError('DELIVERY');
      }

      throw error;
    };
    const operation = async () => {
      if (controller.signal.aborted) {
        throw new ChatError('ABORTED');
      }

      const response = await fetcher(`${basePath}/${scanId}/llm/${endpoint}`, {
        method: body ? 'POST' : 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers: body
          ? { 'Content-Type': 'application/json', ...(framing ? { Accept: 'application/x-ndjson' } : {}) }
          : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      }).catch(networkFailure);

      const format = checkChatResponse(response, current, controller.signal, basePath, limit, framing);
      reader = response.body?.getReader();

      if (!reader) {
        throw new ChatError('INVALID');
      }

      const decoder = createChatDecoder(response, format);
      for (;;) {
        const part = await reader.read().catch(networkFailure);

        if (!current() || controller.signal.aborted) {
          throw new ChatError('STALE');
        }

        if (part.done) {
          break;
        }

        decoder.accept(part.value);
      }

      return decoder.finish(current, controller.signal);
    };
    try {
      return await Promise.race([operation(), controller.stopped]);
    } catch (error) {
      throw error instanceof ChatError ? error : new ChatError('INVALID');
    } finally {
      controller.dispose();
      void reader?.cancel().catch(() => {});
    }
  }

  const bound = <T extends ChatBinding>(value: T, binding: ChatBinding) => {
    if (!sameChatBinding(value, binding) || !current()) {
      throw new ChatError('STALE');
    }

    return value;
  };

  return {
    current,
    async readiness(scanId: string, signal: AbortSignal) {
      const value = chatReadinessSchema.parse(await request(scanId, 'readiness', 8192, signal));

      if (value.scanId !== scanId) {
        throw new ChatError('STALE');
      }

      return value;
    },
    async context(scanId: string, signal: AbortSignal) {
      const value = chatContextSchema.parse(await request(scanId, 'chat/context', 8192, signal));

      if (value.scanId !== scanId) {
        throw new ChatError('STALE');
      }

      return value;
    },
    async history(binding: ChatBinding, signal: AbortSignal) {
      return bound(
        chatHistorySchema.parse(await request(binding.scanId, 'history', 524288, signal)),
        binding,
      );
    },
    async usage(binding: ChatBinding, signal: AbortSignal) {
      const raw = await request(binding.scanId, 'chat/usage', 16384, signal);
      // Reuse TASK15's exact counters/arithmetic validator, not its endpoint or admission promises.
      const wire = z.object({ available: z.boolean() }).parse(raw);
      const unavailable = !wire.available
        ? z
            .strictObject({
              ...chatBindingSchema.shape,
              available: z.literal(false),
              admission: z.strictObject({ status: z.literal('unavailable') }),
            })
            .parse(raw)
        : null;
      const value = usageSchema.parse(
        unavailable
          ? {
              scanId: unavailable.scanId,
              digest: unavailable.digest,
              platform: unavailable.platform,
              reportVersion: unavailable.reportVersion,
              available: false,
              reason: 'unavailable',
              integrationEnabled: true,
              quotaEnabled: true,
            }
          : { ...(raw as object), integrationEnabled: true, quotaEnabled: true },
      );

      if (value.available && value.admission.status !== 'unavailable') {
        throw new ChatError('INVALID');
      }

      return bound(value, binding);
    },
    async chat(
      context: ChatContext,
      question: string,
      mutationId: string,
      signal: AbortSignal,
      grantRevision?: string,
    ) {
      if (!context.enabled || !context.policyVersion || context.pending) {
        throw new ChatError('STALE');
      }

      if (!validChatQuestion(question)) {
        throw new ChatError('INPUT');
      }

      const savedConsent = context.requiresSavedConsent === true;

      if (!savedConsent && !allowsLegacyChat()) {
        throw new ChatError('CHAT_SAVED_CONSENT_UNAVAILABLE');
      }

      if (savedConsent !== (grantRevision !== undefined)) {
        throw new ChatError('INVALID');
      }

      const consent = chatConsentInputSchema.safeParse({
        accepted: true,
        policyVersion: context.policyVersion,
        ...(savedConsent ? { grantRevision } : {}),
      });

      if (!consent.success) {
        throw new ChatError('INVALID');
      }

      const value = chatResultSchema.parse(
        await request(
          context.scanId,
          'chat',
          CHAT_DELIVERY.totalBytes,
          signal,
          {
            epoch: context.epoch,
            revision: context.revision,
            mutationId,
            reportVersion: context.reportVersion,
            question,
            consent: consent.data,
          },
          { context, mutationId },
        ),
      );

      if ('duplicate' in value) {
        throw new ChatError('DUPLICATE');
      }

      if (!chatReceiptMatchesProvider(value.usage, context)) {
        throw new ChatError('INVALID');
      }

      if (value.epoch !== context.epoch || value.revision !== context.revision + 2) {
        throw new ChatError('STALE');
      }

      return bound(value, context);
    },
    async decision(
      context: ChatContext,
      text: string,
      findingIds: string[],
      mutationId: string,
      signal: AbortSignal,
    ) {
      if (!validChatText(text) || findingIds.length > 32 || new Set(findingIds).size !== findingIds.length) {
        throw new ChatError('INPUT');
      }

      const value = z.union([chatHistorySchema, duplicateSchema]).parse(
        await request(context.scanId, 'history/decision', 524288, signal, {
          epoch: context.epoch,
          revision: context.revision,
          mutationId,
          reportVersion: context.reportVersion,
          text,
          findingIds,
        }),
      );

      if (
        value.epoch !== context.epoch ||
        value.revision < context.revision ||
        (!('duplicate' in value) && value.revision !== context.revision + 1)
      ) {
        throw new ChatError('STALE');
      }

      return 'duplicate' in value ? value : bound(value, context);
    },
  };
}
export type ChatClient = ReturnType<typeof createChatClient>;
