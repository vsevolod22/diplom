import { BadGatewayException } from '@nestjs/common';
import {
  failed,
  stoppedError,
  type PaidAccounting,
  type PaidBinding,
  type PaidSendGuard,
} from './paid-dispatch.js';
import { object } from './response.js';
import {
  abortDiagnostic,
  carryDiagnostic,
  diagnose,
  diagnostic,
  rejectedFinishReason,
  type FailurePhase,
} from './provider-diagnostic.js';
// These finite HTTP diagnostics carry neither provider identity nor cost authority.
import { diagnoseOpenAiHttp, readOpenAiHttpError } from './openai-http-diagnostic.js';

type Send = () => undefined;
type Attempt<Usage> = Readonly<{
  binding: PaidBinding;
  guard: PaidSendGuard;
  accounting: PaidAccounting<Usage>;
}>;
type Provider<Usage> = Readonly<{
  dispatch: (signal: AbortSignal, guard: (send: Send) => void) => Promise<Response>;
  acceptsModel: (model: unknown) => boolean;
  normalizeUsage: (raw: unknown) => Usage;
}>;

export function paidRequestInit(signal: AbortSignal, key: string, body: string): RequestInit {
  return {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body,
  };
}

// A rejected guard must stay rejected even if the guard or transport catches the exception.
function createDispatchGuard(
  controller: AbortController,
  binding: PaidBinding,
  guard: PaidSendGuard,
  onSend: () => void,
) {
  let guarded = false,
    sent = false,
    guardCompleted = false,
    guardInvalid = false;
  let guardRejection: BadGatewayException | undefined;
  const rejectGuard = (): never => {
    guardInvalid = true;
    guardRejection ??= failed('dispatch_guard', 'rejected');

    if (!controller.signal.aborted) {
      controller.abort(guardRejection);
    }

    throw guardRejection;
  };
  const requireSynchronousReturn = (value: unknown): void => {
    if (value === undefined) {
      return;
    }

    // Assimilate rejected promises/thenables without trusting their .catch or
    // exposing rejection text. An invalid scalar is rejected by the same gate.
    void new Promise<unknown>((resolve) => resolve(value)).catch(() => {});
    rejectGuard();
  };
  const check = (send: Send) => {
    if (guarded || controller.signal.aborted || typeof send !== 'function') {
      return rejectGuard();
    }

    guarded = true;
    let open = true;
    try {
      const result = guard(binding, () => {
        if (!open || sent || controller.signal.aborted) {
          return rejectGuard();
        }

        sent = true;
        onSend();
        const sendResult: unknown = send();
        requireSynchronousReturn(sendResult);

        return undefined;
      });
      requireSynchronousReturn(result);

      if (!sent || guardInvalid) {
        return rejectGuard();
      }

      guardCompleted = true;
    } catch {
      return rejectGuard();
    } finally {
      open = false;
    }
  };

  return { check, accepted: () => guardCompleted && !guardInvalid };
}

function discard(response: Response) {
  void response.body?.cancel().catch(() => {});
}

function checkHeaders(response: Response, limit: number) {
  if (!/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')) {
    discard(response);
    throw failed('headers', 'invalid_type');
  }

  const length = response.headers.get('content-length');

  if (length !== null && (!/^\d{1,10}$/.test(length) || Number(length) > limit)) {
    discard(response);
    throw failed('headers', 'limit');
  }
}

function decodeEnvelope(chunks: Uint8Array[], acceptsModel: (model: unknown) => boolean) {
  let envelope: unknown;
  try {
    envelope = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw failed('json', 'invalid_json');
  }

  if (!object(envelope)) {
    throw failed('envelope', 'invalid_shape');
  }

  if (!acceptsModel(envelope.model)) {
    throw failed('model', 'mismatch');
  }

  if (
    envelope.service_tier !== undefined &&
    envelope.service_tier !== null &&
    envelope.service_tier !== 'default'
  ) {
    throw failed('envelope', 'invalid_shape');
  }

  return envelope;
}

function recordUsage<Usage extends { normal: boolean }>(
  { binding, accounting }: Attempt<Usage>,
  usage: Usage,
) {
  try {
    if (accounting.observe(binding, usage) !== true) {
      throw failed('accounting', 'observation_failed');
    }
  } catch {
    throw failed('accounting', 'observation_failed');
  }

  if (!usage.normal) {
    throw failed('usage', 'invalid_receipt');
  }
}

function parseContent(envelope: Record<string, unknown>, limit: number): unknown {
  if (
    envelope.error !== undefined ||
    !Array.isArray(envelope.choices) ||
    envelope.choices.length !== 1 ||
    !object(envelope.choices[0])
  ) {
    throw failed('envelope', 'invalid_shape');
  }

  const choice = envelope.choices[0];

  if (choice.finish_reason !== 'stop') {
    throw failed('finish', rejectedFinishReason(choice.finish_reason));
  }

  const message = choice.message;

  if (
    !object(message) ||
    Object.keys(message).some(
      (key) => !['role', 'content', 'refusal', 'tool_calls', 'annotations'].includes(key),
    ) ||
    message.role !== 'assistant' ||
    typeof message.content !== 'string' ||
    message.refusal != null ||
    (message.tool_calls !== undefined &&
      (!Array.isArray(message.tool_calls) || message.tool_calls.length !== 0)) ||
    (message.annotations !== undefined &&
      (!Array.isArray(message.annotations) || message.annotations.length !== 0))
  ) {
    throw failed('content', 'invalid_shape');
  }

  if (Buffer.byteLength(message.content) > limit) {
    throw failed('content', 'limit');
  }

  try {
    return JSON.parse(message.content);
  } catch {
    throw failed('content', 'invalid_json');
  }
}

export async function receivePaidResponse<Usage extends { normal: boolean }>(
  signal: AbortSignal,
  policy: Readonly<{ timeoutMs: number; responseBytes: number }>,
  attempt: Attempt<Usage>,
  provider: Provider<Usage>,
): Promise<{ value: unknown; usage: Usage }> {
  const controller = new AbortController();
  const abort = () => {
    if (diagnostic(signal.reason)) {
      controller.abort(signal.reason);
    } else {
      abortDiagnostic(controller, 'caller_abort');
    }
  };
  signal.addEventListener('abort', abort, { once: true });

  if (signal.aborted) {
    abort();
  }

  const timer = setTimeout(() => abortDiagnostic(controller, 'deadline'), policy.timeoutMs);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let phase: FailurePhase = 'dispatch_guard';
  let httpFailure: { error: BadGatewayException; status: number } | undefined;
  const dispatch = createDispatchGuard(controller, attempt.binding, attempt.guard, () => {
    phase = 'headers';
  });
  try {
    const interrupted = new Promise<never>((_, reject) => {
      if (controller.signal.aborted) {
        reject(stoppedError(controller.signal));
      } else {
        controller.signal.addEventListener('abort', () => reject(stoppedError(controller.signal)), {
          once: true,
        });
      }
    });
    const operation = async () => {
      if (controller.signal.aborted) {
        throw stoppedError(controller.signal);
      }

      const response = await provider.dispatch(controller.signal, dispatch.check);

      if (controller.signal.aborted || !dispatch.accepted()) {
        discard(response);
        throw controller.signal.aborted
          ? stoppedError(controller.signal)
          : failed('dispatch_guard', 'rejected');
      }

      phase = 'headers';

      if (!response.ok || response.status !== 200 || response.redirected) {
        const error = failed('headers', 'http_error');
        httpFailure = { error, status: response.status };
        throw await readOpenAiHttpError(error, response, controller.signal, policy.responseBytes);
      }

      checkHeaders(response, policy.responseBytes);

      if (!response.body) {
        throw failed('body', 'invalid_shape');
      }

      phase = 'body';
      reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      for (;;) {
        const next = await reader.read();

        if (controller.signal.aborted) {
          throw stoppedError(controller.signal);
        }

        if (next.done) {
          break;
        }

        bytes += next.value.byteLength;

        if (bytes > policy.responseBytes) {
          throw failed('body', 'limit');
        }

        if (next.value.byteLength) {
          chunks.push(next.value);
        }
      }
      phase = 'json';
      const envelope = decodeEnvelope(chunks, provider.acceptsModel);
      // Account in the final read continuation, even for an unusable answer.
      phase = 'usage';
      const usage = provider.normalizeUsage(envelope.usage);
      recordUsage(attempt, usage);

      return { value: parseContent(envelope, policy.responseBytes), usage };
    };

    return await Promise.race([operation(), interrupted]);
  } catch (error) {
    // Once error headers arrived, retain their status even if diagnostic-body reading times out.
    const source = httpFailure ? diagnoseOpenAiHttp(httpFailure.error, httpFailure.status) : error;
    throw diagnose(
      carryDiagnostic(source, new BadGatewayException({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' })),
      phase,
      'io_error',
    );
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
    controller.abort();

    if (reader) {
      void reader.cancel().catch(() => {});
    }
  }
}
