import type { QueryClient } from '@tanstack/react-query';
import type { AccountSecurityAction } from './ui/AccountSecurityForm/AccountSecurityForm';

type Outcome = { notice?: string; error?: string; generation: number };
type Pending = {
  key: string;
  generation: number;
  action: AccountSecurityAction;
  result: Promise<Outcome>;
};

// Keep only the status while a request is in flight. Back can rejoin it without the form draft.
const pending = new WeakMap<QueryClient, Pending>();

export function startAccountAction(
  client: QueryClient,
  key: string,
  generation: number,
  action: AccountSecurityAction,
) {
  let settle!: (outcome: Outcome) => void;
  const result = new Promise<Outcome>((resolve) => {
    settle = resolve;
  });
  const entry = { key, generation, action, result };
  pending.set(client, entry);

  return (outcome: Outcome) => {
    if (pending.get(client) === entry) {
      pending.delete(client);
    }

    settle(outcome);
  };
}

export function pendingAccountAction(client: QueryClient, key: string, generation: number) {
  const entry = pending.get(client);

  return entry?.key === key && entry.generation === generation ? entry : null;
}
