import { setTimeout as pause } from 'node:timers/promises';
import { OpenAiProvider, type OpenAiSendGuard } from '../openai-provider.js';
import { prepareOpenAiSummary } from '../openai-prepared-request.js';
import { diagnostic } from '../provider-diagnostic.js';
import { makeOpenAiPolicy, openAiReport, openAiResponse, syntheticOpenAiKey } from './openai-core.fixture.js';

// Every adversarial promise/thenable runs in an isolated process. IPC includes
// counts/finite diagnostics only; rejection values, credentials and bodies never escape.
const [kind = 'rejected-promise', behavior = 'propagate', stage = 'send'] = process.argv.slice(2);
let unhandled = 0,
  sent = 0,
  observed = 0,
  accepted = false;
let failure: ReturnType<typeof diagnostic>, dispatchSignal: AbortSignal | null | undefined;
process.on('unhandledRejection', () => {
  unhandled++;
});
const invalidResult = (): unknown => {
  if (kind === 'resolved-promise') {
    return Promise.resolve(undefined);
  }

  if (kind === 'rejected-promise') {
    return Promise.reject(new Error('synthetic rejection'));
  }

  if (kind === 'rejected-poisoned-catch') {
    const promise = Promise.reject(new Error('synthetic rejection'));

    return Object.defineProperty(promise, 'catch', {
      get() {
        throw new Error('synthetic untrusted catch');
      },
    });
  }

  if (kind === 'resolving-thenable') {
    return {
      then(resolve: (value: unknown) => void) {
        resolve(undefined);
      },
    };
  }

  if (kind === 'rejecting-thenable') {
    return {
      then(_resolve: (value: unknown) => void, reject: (error: Error) => void) {
        reject(new Error('synthetic rejection'));
      },
    };
  }

  if (kind === 'throwing-then') {
    return Object.defineProperty({}, 'then', {
      get() {
        throw new Error('synthetic then refusal');
      },
    });
  }

  if (kind === 'scalar-number') {
    return 0;
  }

  if (kind === 'scalar-null') {
    return null;
  }

  if (kind === 'scalar-object') {
    return {};
  }

  throw new Error('Unknown isolated test mode');
};
const policy = makeOpenAiPolicy(),
  request = prepareOpenAiSummary(openAiReport, policy);
const provider = new OpenAiProvider(policy, syntheticOpenAiKey, {
  async sendGuarded(_endpoint, init, guard) {
    dispatchSignal = init.signal;
    // Deliberately violate only this trust boundary; normal fixtures return undefined.
    const invalidSend = (() => {
      sent++;

      return stage === 'send' ? invalidResult() : undefined;
    }) as unknown as () => undefined;
    try {
      guard(invalidSend);
    } catch (error) {
      if (behavior === 'propagate') {
        throw error;
      }
    }

    if (behavior === 'catch-stall') {
      return new Promise<Response>(() => {});
    }

    return openAiResponse();
  },
});
const sendGuard: OpenAiSendGuard = (_binding, send) => {
  send();

  if (stage === 'guard') {
    return invalidResult();
  }

  return undefined;
};
try {
  await provider.generate(
    request,
    new AbortController().signal,
    {
      assertReserved: () => true,
      observe() {
        observed++;

        return true;
      },
    },
    sendGuard,
  );
  accepted = true;
} catch (error) {
  failure = diagnostic(error);
}
await pause(25);
process.send?.(
  { unhandled, sent, observed, accepted, aborted: dispatchSignal?.aborted ?? false, failure },
  undefined,
  undefined,
  () => {
    process.disconnect?.();
  },
);
