import { PUBLIC_FREE_OUTPUT_TOKENS } from './policy.js';
import {
  DAY,
  checkedQuotaMonetaryPolicy,
  integer,
  quotaUnavailable,
  type AdmissionSignal,
  type LimitVector,
  type MonetaryLimit,
  type QuotaAdmission,
  type QuotaPolicy,
  type Vector,
} from './quota-policy.js';

export type AdmissionKind = 'free' | 'paid' | 'translation';
export type ScopeUsage = {
  limits: LimitVector;
  used: Vector;
  held: Vector;
  carried: Vector;
  remaining: LimitVector;
  warning: boolean;
  exhausted: boolean;
};
export type LifetimeBudget = {
  limitMicros: number;
  usedMicros: number;
  heldMicros: number;
  remainingMicros: number;
};
export type QuotaSnapshot = {
  admission: QuotaAdmission;
  monetaryLimit?: MonetaryLimit;
  lifetimeBudget?: LifetimeBudget;
  // With lifetimeBudget, daily token totals are counters, not admission limits.
  window: { start: number; end: number };
  user: ScopeUsage;
  scan: ScopeUsage;
  reason: 'ready' | 'warning' | 'exhausted' | 'policy_fault';
  signals: Array<{
    scope: 'user' | 'scan';
    dimension: 'input' | 'output' | 'costMicros' | 'all';
    reason: 'warning' | 'exhausted' | 'policy_fault';
  }>;
};

const dimensions = ['input', 'output', 'costMicros'] as const;
type Scope = readonly [name: 'user' | 'scan', usage: ScopeUsage, fault: boolean];
type Totals = Pick<ScopeUsage, 'used' | 'held' | 'carried'>;

export function lifetimeBudget(
  limitMicros: number,
  totals: Pick<LifetimeBudget, 'usedMicros' | 'heldMicros'>,
): LifetimeBudget {
  const usedMicros = integer(totals.usedMicros, Number.MAX_SAFE_INTEGER);
  const heldMicros = integer(totals.heldMicros, Number.MAX_SAFE_INTEGER);
  const total = integer(usedMicros + heldMicros, Number.MAX_SAFE_INTEGER);

  return { limitMicros, usedMicros, heldMicros, remainingMicros: Math.max(0, limitMicros - total) };
}

function total({ used, held, carried }: Totals, dimension: keyof Vector) {
  return used[dimension] + held[dimension] + carried[dimension];
}

function atWarningThreshold(policy: QuotaPolicy, amount: number, cap: number) {
  return amount >= (cap * policy.warningPercent) / 100;
}

export function scopeUsage(policy: QuotaPolicy, limits: LimitVector, totals: Totals): ScopeUsage {
  const checkedTotal = (dimension: keyof Vector) =>
    integer(total(totals, dimension), Number.MAX_SAFE_INTEGER);
  const remaining = {
    input: Math.max(0, limits.input - checkedTotal('input')),
    output: Math.max(0, limits.output - checkedTotal('output')),
    costMicros:
      limits.costMicros === null ? null : Math.max(0, limits.costMicros - checkedTotal('costMicros')),
  };

  return {
    limits,
    used: totals.used,
    held: totals.held,
    carried: totals.carried,
    remaining,
    warning: dimensions.some((dimension) => {
      const cap = limits[dimension];

      return cap !== null && cap > 0 && atWarningThreshold(policy, checkedTotal(dimension), cap);
    }),
    exhausted:
      remaining.input === 0 ||
      remaining.output === 0 ||
      (limits.costMicros !== null &&
        (checkedTotal('costMicros') > limits.costMicros ||
          (limits.costMicros > 0 && remaining.costMicros === 0))),
  };
}

// Keep the daily counters in both scopes even when only the account budget gates admission.
export function applyLifetimeBudget(
  policy: QuotaPolicy,
  budget: LifetimeBudget,
  user: ScopeUsage,
  scan: ScopeUsage,
) {
  for (const scope of [user, scan]) {
    scope.exhausted = budget.remainingMicros === 0;
    scope.warning = atWarningThreshold(policy, budget.usedMicros + budget.heldMicros, budget.limitMicros);
  }
}

export function validateReserve(policy: QuotaPolicy, reserve: Vector, kind: AdmissionKind): void {
  checkedQuotaMonetaryPolicy(policy);

  if (kind === 'free' && policy.monetaryLimit === 'uncapped') {
    throw quotaUnavailable();
  }

  if (kind === 'translation') {
    for (const scope of [policy.user, policy.scan]) {
      integer(scope.input);
      integer(scope.output);
    }
  }

  // Preparation still enforces the narrower provider-specific request envelope.
  const paid = kind === 'paid';
  integer(reserve.input, policy.requestInput);
  integer(reserve.output, paid ? 4096 : PUBLIC_FREE_OUTPUT_TOKENS);
  integer(reserve.costMicros, paid ? policy.observationCostMicros : 0);

  if (reserve.input === 0 || reserve.output === 0 || (paid && reserve.costMicros === 0)) {
    throw quotaUnavailable();
  }
}

function admission(
  policy: QuotaPolicy,
  scopes: readonly Scope[],
  budget: LifetimeBudget | undefined,
  reserve: Vector | undefined,
  kind: AdmissionKind,
): QuotaAdmission {
  if (!reserve) {
    return { status: 'unavailable' };
  }

  validateReserve(policy, reserve, kind);
  const signals: AdmissionSignal[] = [];
  for (const [name, scope, fault] of scopes) {
    if (fault) {
      signals.push({ scope: name, dimension: 'all', reason: 'policy_fault' });
    }

    if (budget) {
      continue;
    }

    for (const dimension of dimensions) {
      const remaining = scope.remaining[dimension];

      if (remaining !== null && reserve[dimension] > remaining) {
        signals.push({
          scope: name,
          dimension,
          reason: 'insufficient',
          required: reserve[dimension],
          remaining,
        });
      }
    }
  }

  if (budget && reserve.costMicros > budget.remainingMicros) {
    signals.push({
      scope: 'user',
      dimension: 'costMicros',
      reason: 'insufficient',
      required: reserve.costMicros,
      remaining: budget.remainingMicros,
    });
  }

  return Object.freeze({
    status: scopes.some(([, , fault]) => fault) ? 'policy_fault' : signals.length ? 'insufficient' : 'fits',
    reserve: Object.freeze({ ...reserve }),
    signals: Object.freeze(signals.map((signal) => Object.freeze(signal))),
  });
}

function dailySignals(
  policy: QuotaPolicy,
  name: 'user' | 'scan',
  scope: ScopeUsage,
  signals: QuotaSnapshot['signals'],
) {
  for (const dimension of dimensions) {
    const amount = total(scope, dimension);
    const cap = scope.limits[dimension];

    if (cap === null) {
      continue;
    }

    // A zero cost cap permits free requests until a positive charge is recorded.
    if (scope.remaining[dimension] === 0 && (dimension !== 'costMicros' || cap > 0 || amount > 0)) {
      signals.push({ scope: name, dimension, reason: 'exhausted' });
    } else if (cap > 0 && atWarningThreshold(policy, amount, cap)) {
      signals.push({ scope: name, dimension, reason: 'warning' });
    }
  }
}

type BudgetState = {
  window: number;
  user: ScopeUsage;
  scan: ScopeUsage;
  userFault: boolean;
  scanFault: boolean;
  lifetimeBudget?: LifetimeBudget;
};

export function quotaSnapshot(
  policy: QuotaPolicy,
  { window, user, scan, userFault, scanFault, lifetimeBudget }: BudgetState,
  reserve: Vector | undefined,
  kind: AdmissionKind,
): QuotaSnapshot {
  const scopes = [
    ['user', user, userFault],
    ['scan', scan, scanFault],
  ] as const;
  const signals: QuotaSnapshot['signals'] = [];
  for (const [name, scope, fault] of scopes) {
    if (fault) {
      signals.push({ scope: name, dimension: 'all', reason: 'policy_fault' });
    }

    if (!lifetimeBudget) {
      dailySignals(policy, name, scope, signals);
    }
  }

  if (lifetimeBudget && (user.exhausted || user.warning)) {
    signals.push({
      scope: 'user',
      dimension: 'costMicros',
      reason: user.exhausted ? 'exhausted' : 'warning',
    });
  }

  return {
    admission: admission(policy, scopes, lifetimeBudget, reserve, kind),
    ...(lifetimeBudget ? { lifetimeBudget } : {}),
    ...(policy.monetaryLimit !== undefined ? { monetaryLimit: policy.monetaryLimit } : {}),
    window: { start: window, end: window + DAY },
    user,
    scan,
    signals,
    reason:
      userFault || scanFault
        ? 'policy_fault'
        : user.exhausted || scan.exhausted
          ? 'exhausted'
          : user.warning || scan.warning
            ? 'warning'
            : 'ready',
  };
}
