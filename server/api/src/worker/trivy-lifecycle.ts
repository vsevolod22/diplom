import type { ChildProcess } from 'node:child_process';
import { TextDecoder } from 'node:util';

export function trackTrivy<Result>(
  child: ChildProcess,
  options: { timeoutMs: number; signal?: AbortSignal },
  controls: {
    maxBytes: number;
    initiallyCancelled: boolean;
    killChild: () => void;
    stopWorker: () => void;
    fail: (timeout: boolean) => Result;
    resolve: (result: Result) => void;
  },
) {
  let closed = false;
  let killed = false;
  let timedOut = false;
  let cancelled = controls.initiallyCancelled;
  let bytes = 0;
  const chunks: Buffer[] = [];
  let fallback: ReturnType<typeof setTimeout> | undefined;
  const kill = () => {
    if (killed) {
      return;
    }

    killed = true;
    controls.killChild();
    // A descendant may hold stdout open after exit; terminate the isolated container.
    fallback = setTimeout(() => controls.stopWorker(), 2000);
  };
  const abort = () => {
    cancelled = true;
    kill();
    controls.stopWorker();
  };
  const timer = setTimeout(() => {
    timedOut = true;
    kill();
  }, options.timeoutMs);
  const clearTimers = () => {
    clearTimeout(timer);
    clearTimeout(fallback);
  };
  const finish = (result: Result) => {
    if (closed) {
      return;
    }

    closed = true;
    clearTimers();
    options.signal?.removeEventListener('abort', abort);
    controls.resolve(result);
  };
  child.stdout?.on('data', (chunk: Buffer) => {
    if (killed) {
      return;
    }

    bytes += chunk.length;

    if (bytes > controls.maxBytes) {
      kill();
    } else {
      chunks.push(chunk);
    }
  });

  return {
    kill,
    finish,
    clearTimers,
    isClosed: () => closed,
    finishIfFailed(code: number | null) {
      if (cancelled || timedOut || killed || code !== 0 || !child.stdout) {
        finish(controls.fail(timedOut));

        return true;
      }

      return false;
    },
    readReport(): unknown {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes));

      return JSON.parse(text);
    },
    // Install only after error and close handlers: kill can cause a synchronous close.
    listenForAbort(alreadyAborted = cancelled) {
      if (alreadyAborted) {
        abort();
      } else {
        options.signal?.addEventListener('abort', abort, { once: true });
      }

      if (options.signal?.aborted && !cancelled) {
        abort();
      }
    },
  };
}
