import type { UserComparison } from '../../model/scanConfigComparisonPolicy';
import type { summarizeCveChanges, summarizeInventoryChanges } from '../../model/summarizeScanChanges';

export type ChangeSummary = {
  findings: ReturnType<typeof summarizeCveChanges>;
  packages: ReturnType<typeof summarizeInventoryChanges>;
  user: UserComparison;
};

export type CveSummary = NonNullable<ChangeSummary['findings']>;
export type InventorySummary = NonNullable<ChangeSummary['packages']>;
