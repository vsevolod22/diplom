import { closeSync, lstatSync, openSync } from 'node:fs';
import { join } from 'node:path';
import { HistoryStore } from './history-store.js';
import { QuotaLedger } from './quota-ledger.js';
import { quotaPolicyFromEnvironment } from './quota-policy.js';

const sqliteSuffixes = ['', '-journal', '-wal', '-shm'];

export function requireAbsentLlmStores(directory: string) {
  for (const name of ['llm-history.sqlite', 'llm-usage.sqlite']) {
    const path = join(directory, name);

    if (sqliteSuffixes.some((suffix) => lstatSync(path + suffix, { throwIfNoEntry: false }))) {
      throw new Error('B0_LLM_STORES_PRESENT');
    }
  }
}

// The caller owns an empty private staging directory. Never initialize over an
// existing quota DB: QuotaLedger's initialize mode also allows existing stores.
export function initializeEmptyLlmStores(directory: string, environment: NodeJS.ProcessEnv) {
  const policy = quotaPolicyFromEnvironment(environment);

  if (!policy || policy.lifetimeUserCostMicros !== Number(environment.LLM_QUOTA_LIFETIME_USER_COST_MICROS)) {
    throw new Error('B0_LLM_CONFIGURATION_INVALID');
  }

  requireAbsentLlmStores(directory);
  const historyPath = join(directory, 'llm-history.sqlite');
  const quotaPath = join(directory, 'llm-usage.sqlite');
  new HistoryStore(historyPath, true).close();
  closeSync(openSync(quotaPath, 'wx', 0o600));
  new QuotaLedger(quotaPath, policy, Date.now, true).close();

  const history = new HistoryStore(historyPath);
  try {
    history.requireSummaryReservationSchema();
  } finally {
    history.close();
  }
  new QuotaLedger(quotaPath, policy).close();

  return policy.version;
}
