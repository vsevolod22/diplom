import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { writeCompletedDelivery } from './history-delivery.js';
import type { HistoryResult } from './history.service.js';

export function watchDisconnect(req: IncomingMessage, res: ServerResponse) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  req.on('aborted', abort);
  res.on('close', abort);

  return {
    signal: controller.signal,
    abort,
    detach() {
      req.off('aborted', abort);
      res.off('close', abort);
    },
  };
}

// Keep disconnects observable until release, even if the writer failed.
export function releaseLlmResponse(result: Pick<HistoryResult, 'release'> | undefined, detach: () => void) {
  try {
    result?.release?.();
  } finally {
    detach();
  }
}

// Keep the exception instance: diagnostics and GitHub usage are bound to its identity.
export async function safeLlmOperation<T>(operation: () => T): Promise<Awaited<T>> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof HttpException) {
      throw error;
    }

    throw new ServiceUnavailableException({ errorCode: 'LLM_UNAVAILABLE' });
  }
}

export function writeLlmJson(res: ServerResponse, result: Pick<HistoryResult, 'value' | 'write'>) {
  const body = JSON.stringify(result.value);
  // The final authorization check must enclose both headers and body.
  result.write(() => {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(body);
  });
}

export async function historyResponse(
  res: ServerResponse,
  operation: () => HistoryResult | Promise<HistoryResult>,
) {
  const result = await safeLlmOperation(operation);
  writeLlmJson(res, result);
}

// Only NDJSON waits for socket completion. JSON is published synchronously in the controller.
export function writeChatDelivery(res: ServerResponse, result: HistoryResult, signal: AbortSignal) {
  if (!result.delivery) {
    throw new ServiceUnavailableException({ errorCode: 'LLM_UNAVAILABLE' });
  }

  return safeLlmOperation(() =>
    writeCompletedDelivery(
      {
        delivery: result.delivery!,
        outputTokens: result.outputTokens,
        write: result.write,
        release: () => result.release?.(),
      },
      res,
      signal,
    ),
  );
}
