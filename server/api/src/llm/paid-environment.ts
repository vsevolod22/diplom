export function validAccountingRevision(value: unknown): value is string {
  return typeof value === 'string' && value !== 'undecided' && /^[A-Za-z0-9._-]{1,80}$/.test(value);
}

// Keep reads lazy: policy limits follow prices, and concurrency follows policy validation.
export function paidEnvironmentLimits(
  env: Readonly<Record<string, string | undefined>>,
  prefix: 'OPENAI' | 'MODULEAPI',
  errorMessage: string,
) {
  function positive(name: string, max = Number.MAX_SAFE_INTEGER): number {
    const text = env[`${prefix}_${name}`];

    if (typeof text !== 'string' || !/^[1-9][0-9]{0,15}$/.test(text)) {
      throw new Error(errorMessage);
    }

    const value = Number(text);

    if (!Number.isSafeInteger(value) || value > max) {
      throw new Error(errorMessage);
    }

    return value;
  }

  function budgets(mode: 'capped' | 'uncapped') {
    if (mode === 'uncapped') {
      if (
        ['REQUEST_BUDGET_MICROS', 'USER_BUDGET_MICROS', 'SCAN_BUDGET_MICROS'].some(
          (name) => env[`${prefix}_${name}`] !== undefined,
        )
      ) {
        return null;
      }

      return { requestBudgetMicros: null, userBudgetMicros: null, scanBudgetMicros: null };
    }

    const requestBudgetMicros = positive('REQUEST_BUDGET_MICROS');
    const userBudgetMicros = positive('USER_BUDGET_MICROS', 1_000_000);
    const scanBudgetMicros = positive('SCAN_BUDGET_MICROS', 1_000_000);

    if (Math.min(userBudgetMicros, scanBudgetMicros) < requestBudgetMicros) {
      return null;
    }

    return { requestBudgetMicros, userBudgetMicros, scanBudgetMicros };
  }

  function policyLimits() {
    return {
      timeoutMs: positive('TIMEOUT_MS'),
      requestBytes: positive('REQUEST_BYTES'),
      responseBytes: positive('RESPONSE_BYTES'),
      inputTokens: positive('INPUT_TOKENS'),
      outputTokens: positive('OUTPUT_TOKENS'),
      findings: positive('FINDINGS'),
    };
  }

  return { positive, budgets, policyLimits };
}
