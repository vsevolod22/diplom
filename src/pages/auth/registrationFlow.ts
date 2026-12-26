import type { QueryClient } from '@tanstack/react-query';
import type { RateLimitWait } from '@/features/auth/model/useRateLimitWait';
import { scanSession } from '@/shared/api/auth/scanSession';

type Draft = {
  email: string;
  agreementAccepted: boolean;
};

type State = { busy: boolean; error?: string; rateLimit?: RateLimitWait; successGeneration?: number };

function createRegistrationFlow(key: string) {
  let state: State = { busy: false };
  const listeners = new Set<() => void>();

  return {
    key,
    draft: null as Draft | null,
    read: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    update(next: State) {
      state = next;
      listeners.forEach((listener) => listener());
    },
  };
}

export type RegistrationFlow = ReturnType<typeof createRegistrationFlow>;
// One draft per app, in memory. Never retain the password or POST response.
type Excursion = {
  flow: RegistrationFlow;
  generation: number;
  next?: 'login' | 'register';
  loginKey?: string;
};
const excursions = new WeakMap<QueryClient, Excursion>();

export function registrationFlow(client: QueryClient, key: string) {
  const previous = excursions.get(client);

  if (previous && (previous.flow.key === key || previous.next === 'register')) {
    const { generation } = scanSession();

    if (previous.generation === generation || previous.flow.read().successGeneration === generation) {
      return previous.flow;
    }
  }

  return createRegistrationFlow(key);
}

export function preserveRegistration(
  client: QueryClient,
  flow: RegistrationFlow,
  draft: Draft,
  viaLogin = false,
) {
  flow.draft = draft;
  excursions.set(client, {
    flow,
    generation: scanSession().generation,
    next: viaLogin ? 'login' : undefined,
  });
}

export function bindRegistrationLogin(client: QueryClient, key: string) {
  const previous = excursions.get(client);

  if (previous?.next !== 'login') {
    return;
  }

  previous.loginKey = key;
  delete previous.next;
}

export function resumeRegistration(client: QueryClient, loginKey: string) {
  const previous = excursions.get(client);

  if (previous?.loginKey === loginKey) {
    previous.next = 'register';
  }
}

export function consumeRegistrationDraft(client: QueryClient, flow: RegistrationFlow, key: string) {
  if (excursions.get(client)?.flow === flow) {
    excursions.delete(client);
  }

  flow.key = key;
  flow.draft = null;
}
