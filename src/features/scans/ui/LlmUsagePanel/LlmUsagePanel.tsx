import type { ComponentType } from 'react';
import type { LifetimeBudget, UsageBinding, UsageClient } from '@/shared/api/scans/llmUsageClient';

type Props = { binding: UsageBinding | null; refreshVersion: number; client?: UsageClient };

function AccountLimitsLink() {
  return <a href="/account#account-ai-limits">Лимиты ИИ — в аккаунте</a>;
}

// Keep existing callers compatible without reading or publishing scan-bound account counters.
export const LlmUsagePanel: ComponentType<Props> = AccountLimitsLink;
export const LifetimeBudgetDetails: ComponentType<{ budget: LifetimeBudget }> = AccountLimitsLink;
