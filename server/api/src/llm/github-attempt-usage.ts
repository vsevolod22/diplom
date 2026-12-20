// Only the orchestration of this request can assert dispatch or durable usage.
// Neither a provider HTTP status nor a reserve proves what was charged.
type AttemptUsage = 'not-dispatched' | 'unconfirmed' | 'estimated';
const usage = new WeakMap<object, AttemptUsage>();

export function markGitHubAttemptUsage(target: object, dispatched: boolean, observed: boolean): void {
  if (!usage.has(target)) {
    usage.set(target, observed ? 'estimated' : dispatched ? 'unconfirmed' : 'not-dispatched');
  }
}

export function githubAttemptUsageHeaders(target: unknown): Record<string, string> {
  const state = target && typeof target === 'object' ? usage.get(target) : undefined;

  return state ? { 'X-LLM-Attempt-Usage': state } : {};
}
