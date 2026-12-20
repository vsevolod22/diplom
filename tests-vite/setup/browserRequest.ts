import { transferableAbortController } from 'node:util';

// Vitest's jsdom environment provides DOM signals but uses Node's Request,
// which requires a Node signal. Bridge only at the Request boundary so event
// listeners in jsdom still receive real DOM signals.
const NativeRequest = globalThis.Request;
const nativeSignalPrototype = Object.getPrototypeOf(transferableAbortController().signal);

globalThis.Request = class Request extends NativeRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    const signal = init?.signal;

    if (
      !signal ||
      !(signal instanceof AbortSignal) ||
      Object.prototype.isPrototypeOf.call(nativeSignalPrototype, signal)
    ) {
      super(input, init);

      return;
    }

    const controller = transferableAbortController();
    const abort = () => controller.abort(signal.reason);

    if (signal.aborted) {
      abort();
    } else {
      signal.addEventListener('abort', abort, { once: true });
    }

    super(input, { ...init, signal: controller.signal });
  }
};
