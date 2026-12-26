import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { LlmPolicy } from './policy.js';
import { checkedPreparedTranslation, type PreparedRequest } from './prepared-request.js';
import { translationPolicy } from './translation-contract.js';
import {
  checkedOpenAiQuotaContext,
  checkedOpenAiQuotaUsage,
  type OpenAiQuotaContext,
} from './openai-quota-context.js';
import type { OpenAiUsage } from './openai-usage.js';
import {
  checkedModuleApiQuotaContext,
  checkedModuleApiQuotaUsage,
  type ModuleApiQuotaContext,
} from './moduleapi-quota-context.js';
import type { ModuleApiUsage } from './moduleapi-usage.js';
import {
  DAY,
  checkedQuotaMonetaryPolicy,
  quotaExceeded,
  quotaUnavailable,
  type QuotaPolicy,
  type UsageObservation,
  type Vector,
} from './quota-policy.js';
import {
  bindingValues,
  freeCharge,
  freeReceipt,
  matchesFree,
  paidCharge,
  paidMatcher,
  paidReceipt,
  scanKey,
  translationMatcher,
  userKey,
  validateBinding,
  type AttemptRow,
  type FreeKind,
  type MatchesAttempt,
  type PaidContext,
  type PaidUsage,
  type QuotaBindings,
} from './quota-accounting.js';
import * as attempts from './quota-attempts.js';
import {
  applyLifetimeBudget,
  lifetimeBudget,
  quotaSnapshot,
  scopeUsage,
  validateReserve,
  type AdmissionKind,
  type LifetimeBudget,
  type QuotaSnapshot,
} from './quota-budget.js';
import {
  checkQuotaFile,
  checkQuotaReader,
  checkQuotaStorage,
  openQuotaReader,
  openQuotaWriter,
  withQuotaTimeout,
} from './quota-database.js';

export type { QuotaBindings } from './quota-accounting.js';
export type { LifetimeBudget, QuotaSnapshot, ScopeUsage } from './quota-budget.js';
export type TranslationQuotaAttempt = Readonly<{
  dispatch(): boolean;
  dispatchGuarded(busyMs: number, beforeSend: () => void, send: () => void): boolean;
  observe(observation: UsageObservation): boolean;
  release(): boolean;
}>;

// Choose the provider at the entry point, then check its branded context again
// whenever the original policy is needed inside a transaction.
type PaidQuota = { context: PaidContext; readQuota: () => QuotaPolicy };
const openAiQuota = (context: OpenAiQuotaContext): PaidQuota => ({
  context,
  readQuota: () => checkedOpenAiQuotaContext(context).quota,
});
const moduleApiQuota = (context: ModuleApiQuotaContext): PaidQuota => ({
  context,
  readQuota: () => checkedModuleApiQuotaContext(context).quota,
});

function paidPolicySnapshot({ context, readQuota }: PaidQuota) {
  return JSON.stringify({ ...readQuota(), paidAccounting: context.accounting });
}

// The dispatch has committed. Only a rejected synchronous guard proves that this
// invocation did not send. Once send is entered, even a throw retains the liability.
function sendAfterDispatch(
  kind: 'paid' | 'translation',
  beforeSend: () => void,
  send: () => void,
  compensate: () => void,
): boolean {
  try {
    const result: unknown = beforeSend();

    if (result !== undefined) {
      if (kind === 'translation') {
        void Promise.resolve(result).catch(() => {});
      } else {
        // Consume rejected promises/thenables without trusting an arbitrary .catch.
        void new Promise<unknown>((resolve) => resolve(result)).catch(() => {});
      }

      throw quotaUnavailable();
    }
  } catch (error) {
    try {
      compensate();
    } catch {
      /* Failed compensation retains liability and the original rejection. */
    }
    throw error;
  }
  send();

  return true;
}

// Both scopes account for the same attempt. Each state change and its safety
// checks run on the same connection under one SQLite write lock.
export class QuotaLedger {
  private readonly db: Database.Database;
  private readonly path: string;

  constructor(
    path: string,
    readonly policy: QuotaPolicy,
    private readonly clock: () => number = Date.now,
    initialize = false,
  ) {
    checkedQuotaMonetaryPolicy(policy);
    const writer = openQuotaWriter(path, policy, initialize);
    this.path = writer.path;
    this.db = writer.db;
  }

  // The account view never opens a writer, advances the clock or runs cleanup.
  static readLifetimeBudget(path: string, policy: QuotaPolicy, subject: string): LifetimeBudget {
    let db: Database.Database | undefined;
    try {
      checkedQuotaMonetaryPolicy(policy);
      const limit = policy.lifetimeUserCostMicros;

      if (limit === undefined || !subject || subject.length > 200) {
        throw quotaUnavailable();
      }

      db = openQuotaReader(path, policy);
      const reader = db;

      return reader.transaction(() => {
        checkQuotaReader(reader, policy);

        return lifetimeBudget(limit, attempts.lifetimeTotals(reader, userKey(subject)));
      })();
    } catch {
      throw quotaUnavailable();
    } finally {
      db?.close();
    }
  }

  close() {
    this.db.close();
  }

  // Synchronous send guards can request a tighter bound than the connection default.
  withBusyTimeout<T>(busyMs: number, action: () => T): T {
    if (!Number.isInteger(busyMs) || busyMs < 0 || busyMs > this.policy.busyMs) {
      throw quotaUnavailable();
    }

    return withQuotaTimeout(this.db, busyMs, action);
  }

  private time(): number {
    return attempts.checkedTime(this.db, this.clock());
  }

  #read<T>(operation: () => T): T {
    try {
      return this.db.transaction(() => {
        checkQuotaStorage(this.db, this.path, this.policy);

        return operation();
      })();
    } catch {
      throw quotaUnavailable();
    }
  }

  private write<T>(operation: () => T): T {
    try {
      return this.db
        .transaction(() => {
          checkQuotaFile(this.path, this.policy);
          const result = operation();
          checkQuotaStorage(this.db, this.path, this.policy);

          return result;
        })
        .immediate();
    } catch (error) {
      if (error instanceof Error && 'getStatus' in error) {
        throw error;
      }

      throw quotaUnavailable();
    }
  }

  private snapshotAt(
    subject: string,
    scanId: string,
    time: number,
    reserve?: Vector,
    kind: AdmissionKind = 'free',
  ): QuotaSnapshot {
    const window = Math.floor(time / DAY) * DAY;
    const owner = userKey(subject);
    const target = scanKey(subject, scanId);
    const user = scopeUsage(
      this.policy,
      this.policy.user,
      attempts.scopeTotals(this.db, 'user_key', owner, window),
    );
    const scan = scopeUsage(
      this.policy,
      this.policy.scan,
      attempts.scopeTotals(this.db, 'scan_key', target, window),
    );
    // Translations still enforce daily tokens and policy faults under a lifetime budget.
    const limit = kind === 'translation' ? undefined : this.policy.lifetimeUserCostMicros;
    const budget =
      limit === undefined ? undefined : lifetimeBudget(limit, attempts.lifetimeTotals(this.db, owner));

    if (budget) {
      applyLifetimeBudget(this.policy, budget, user, scan);
    }

    const faults = attempts.policyFaults(this.db, owner, target);
    const state = { window, user, scan, lifetimeBudget: budget, ...faults };

    return quotaSnapshot(this.policy, state, reserve, kind);
  }

  snapshot(subject: string, scanId: string, reserve?: Vector): QuotaSnapshot {
    return this.#read(() => this.snapshotAt(subject, scanId, this.time(), reserve));
  }

  reserve(binding: QuotaBindings, reserve: Vector): string {
    return this.reserveAttempt(binding, reserve);
  }

  private reserveAttempt(
    binding: QuotaBindings,
    reserve: Vector,
    accounting: attempts.AttemptAccounting = { kind: 'free' },
    singleSend = false,
  ): string {
    return this.write(() => {
      // Sample the authoritative clock only after BEGIN IMMEDIATE.
      const time = this.time();
      validateBinding(binding);
      validateReserve(this.policy, reserve, accounting.kind);
      const keys = bindingValues(binding);

      if (singleSend) {
        attempts.checkSingleSend(this.db, keys, time);
      }

      attempts.cleanupReleased(this.db, this.policy, time);
      const view = this.snapshotAt(binding.subject, binding.scanId, time, reserve, accounting.kind);

      if (view.admission.status !== 'fits') {
        throw quotaExceeded(view.admission);
      }

      const id = randomUUID();
      attempts.insertReservation(this.db, this.policy, {
        id,
        keys,
        accounting,
        window: view.window.start,
        time,
        reserve,
      });
      attempts.advanceClock(this.db, time);

      return id;
    });
  }

  reserveTranslation(
    binding: Omit<QuotaBindings, 'policyVersion' | 'requestHash'>,
    request: PreparedRequest,
    policy: LlmPolicy,
  ): TranslationQuotaAttempt {
    checkedPreparedTranslation(request, policy);
    const bound = { ...binding, policyVersion: translationPolicy(policy), requestHash: request.hash };
    const snapshot = JSON.stringify({ ...this.policy, translationAccounting: 'openrouter-pinned-free-v1' });
    const id = this.reserveAttempt(bound, request.reserve, { kind: 'translation', snapshot });
    const matches = translationMatcher(bound, request, snapshot);
    const dispatch = () => this.dispatchFree(id, matches);
    const releaseUnsent = () =>
      this.write(() => {
        if (attempts.findAttempt(this.db, id, matches)) {
          attempts.releaseUnsentTranslation(this.db, id);
        }
      });

    return Object.freeze<TranslationQuotaAttempt>({
      dispatch,
      dispatchGuarded: (busyMs, beforeSend, send) => {
        if (!this.withBusyTimeout(busyMs, dispatch)) {
          return false;
        }

        return sendAfterDispatch('translation', beforeSend, send, () =>
          this.withBusyTimeout(busyMs, releaseUnsent),
        );
      },
      observe: (usage) => this.observeFree(id, usage, matches, 'translation'),
      release: () => this.releaseFree(id, matches),
    });
  }

  private dispatchFree(id: string, matches: MatchesAttempt = matchesFree): boolean {
    return this.write(() => {
      const row = attempts.findAttempt(this.db, id, matches);

      return !!row && attempts.dispatchFree(this.db, id, () => this.time());
    });
  }

  private releaseFree(id: string, matches: MatchesAttempt = matchesFree): boolean {
    return this.write(() => {
      const row = attempts.findAttempt(this.db, id, matches);

      return !!row && attempts.releaseReserved(this.db, id);
    });
  }

  private observeFree(
    id: string,
    observation: UsageObservation,
    matches: MatchesAttempt = matchesFree,
    kind: FreeKind = 'free',
  ): boolean {
    return this.write(() => {
      const row = attempts.findAttempt(this.db, id, matches);

      if (!row) {
        return false;
      }

      const { receipt, reportedCost } = freeReceipt(observation, kind);

      if (row.state === 'settled' || row.state === 'fault') {
        return row.receipt === receipt && row.state === 'settled';
      }

      if (row.state !== 'dispatched' || this.time() > row.expires) {
        return false;
      }

      const charge = freeCharge(row, observation, reportedCost, this.policy, kind);

      if (!charge) {
        return false;
      }

      attempts.recordCharge(this.db, id, receipt, charge);

      return charge.normal;
    });
  }

  snapshotOpenAi(context: OpenAiQuotaContext): QuotaSnapshot {
    return this.#snapshotPaid(openAiQuota(context));
  }

  reserveOpenAi(context: OpenAiQuotaContext): string {
    return this.#reservePaid(openAiQuota(context), false);
  }

  assertOpenAiReserved(id: string, context: OpenAiQuotaContext): boolean {
    return this.#assertPaidReserved(id, openAiQuota(context));
  }

  dispatchOpenAi(id: string, context: OpenAiQuotaContext): boolean {
    return this.#dispatchPaid(id, openAiQuota(context));
  }

  dispatchOpenAiGuarded(
    id: string,
    context: OpenAiQuotaContext,
    beforeSend: () => void,
    send: () => void,
  ): boolean {
    if (!this.dispatchOpenAi(id, context)) {
      return false;
    }

    return this.#sendPaid(id, openAiQuota(context), beforeSend, send);
  }

  releaseOpenAi(id: string, context: OpenAiQuotaContext): boolean {
    return this.#releasePaid(id, openAiQuota(context));
  }

  observeOpenAi(id: string, context: OpenAiQuotaContext, observation: OpenAiUsage): boolean {
    checkedOpenAiQuotaUsage(context, observation);

    return this.#observePaid(id, openAiQuota(context), observation);
  }

  snapshotModuleApi(context: ModuleApiQuotaContext): QuotaSnapshot {
    return this.#snapshotPaid(moduleApiQuota(context));
  }

  moduleApiAlreadySent(context: ModuleApiQuotaContext): boolean {
    this.#checkCurrentPolicy(moduleApiQuota(context));

    return this.#read(() => attempts.alreadySent(this.db, context.binding));
  }

  reserveModuleApi(
    context: ModuleApiQuotaContext,
    { singleSend = false }: { singleSend?: boolean } = {},
  ): string {
    return this.#reservePaid(moduleApiQuota(context), singleSend);
  }

  assertModuleApiReserved(id: string, context: ModuleApiQuotaContext): boolean {
    return this.#assertPaidReserved(id, moduleApiQuota(context));
  }

  dispatchModuleApi(id: string, context: ModuleApiQuotaContext): boolean {
    return this.#dispatchPaid(id, moduleApiQuota(context));
  }

  dispatchModuleApiGuarded(
    id: string,
    context: ModuleApiQuotaContext,
    beforeSend: () => void,
    send: () => void,
  ): boolean {
    if (!this.dispatchModuleApi(id, context)) {
      return false;
    }

    return this.#sendPaid(id, moduleApiQuota(context), beforeSend, send);
  }

  releaseModuleApi(id: string, context: ModuleApiQuotaContext): boolean {
    return this.#releasePaid(id, moduleApiQuota(context));
  }

  observeModuleApi(id: string, context: ModuleApiQuotaContext, observation: ModuleApiUsage): boolean {
    checkedModuleApiQuotaUsage(context, observation);

    return this.#observePaid(id, moduleApiQuota(context), observation);
  }

  dispatch(id: string): boolean {
    return this.dispatchFree(id);
  }

  release(id: string): boolean {
    return this.releaseFree(id);
  }

  observe(id: string, observation: UsageObservation): boolean {
    return this.observeFree(id, observation);
  }

  #checkCurrentPolicy(source: PaidQuota) {
    if (JSON.stringify(source.readQuota()) !== JSON.stringify(this.policy)) {
      throw quotaUnavailable();
    }
  }

  // Only provider entry points may supply readers. Recheck the binding inside each transaction.
  #paidRow(id: string, source: PaidQuota): AttemptRow | undefined {
    const snapshot = paidPolicySnapshot(source);

    return attempts.findAttempt(this.db, id, paidMatcher(source.context, snapshot));
  }

  #snapshotPaid(source: PaidQuota): QuotaSnapshot {
    this.#checkCurrentPolicy(source);
    const { context } = source;

    return this.#read(() =>
      this.snapshotAt(context.binding.subject, context.binding.scanId, this.time(), context.reserve, 'paid'),
    );
  }

  #reservePaid(source: PaidQuota, singleSend: boolean): string {
    this.#checkCurrentPolicy(source);
    const { context } = source;

    return this.reserveAttempt(
      context.binding,
      context.reserve,
      { kind: 'paid', snapshot: paidPolicySnapshot(source) },
      singleSend,
    );
  }

  #assertPaidReserved(id: string, source: PaidQuota): boolean {
    this.#checkCurrentPolicy(source);

    return this.#read(() => {
      const row = this.#paidRow(id, source);

      return !!row && row.state === 'reserved' && row.expires >= this.time();
    });
  }

  #dispatchPaid(id: string, source: PaidQuota): boolean {
    this.#checkCurrentPolicy(source);

    return this.write(() => {
      const time = this.time();
      const row = this.#paidRow(id, source);

      if (!row || row.state !== 'reserved' || row.expires < time) {
        return false;
      }

      const dispatched = attempts.dispatchPaid(this.db, id);
      attempts.advanceClock(this.db, time);

      return dispatched;
    });
  }

  #sendPaid(id: string, source: PaidQuota, beforeSend: () => void, send: () => void): boolean {
    return sendAfterDispatch('paid', beforeSend, send, () =>
      this.write(() => {
        const row = this.#paidRow(id, source);

        if (row && row.state === 'dispatched' && row.receipt === null) {
          attempts.releaseUnsentPaid(this.db, id);
        }
      }),
    );
  }

  #releasePaid(id: string, source: PaidQuota): boolean {
    return this.write(() => this.#paidRow(id, source) !== undefined && attempts.releaseReserved(this.db, id));
  }

  #observePaid(id: string, source: PaidQuota, observation: PaidUsage): boolean {
    return this.write(() => {
      const row = this.#paidRow(id, source);

      if (!row) {
        return false;
      }

      const receipt = paidReceipt(source.context, observation);

      if (row.state === 'settled' || row.state === 'fault') {
        return row.state === 'settled' && row.receipt === receipt;
      }

      const time = this.time();

      if (row.state !== 'dispatched' || time > row.expires) {
        return false;
      }

      // Settlement uses the reservation's original policy, including after a provider change.
      const charge = paidCharge(row, observation, source.readQuota());

      if (!charge) {
        return false;
      }

      attempts.recordCharge(this.db, id, receipt, charge);
      attempts.advanceClock(this.db, time);

      return charge.normal;
    });
  }
}
