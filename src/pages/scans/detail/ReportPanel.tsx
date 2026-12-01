import type { ReactNode } from 'react';
import * as Tabs from '@radix-ui/react-tabs';

import type { ReportTab } from '@/features/scans/report/navigation/reportAnchors';
import { ScanSelectVisibility } from '@/shared/ui/ScanSelect';

export function ReportPanel({
  value,
  tabbed,
  selected,
  children,
}: {
  value: ReportTab;
  tabbed: boolean;
  selected: boolean;
  children: ReactNode;
}) {
  // Keep the same subtree (including pagers and in-flight reads) when a panel is hidden.
  const hidden = tabbed && !selected;
  return (
    <Tabs.Content
      value={value}
      forceMount
      hidden={hidden}
      inert={hidden}
      className="scan-a1__tab-panel"
      {...(!tabbed && { role: undefined, 'aria-labelledby': undefined, tabIndex: undefined, id: undefined })}
    >
      <ScanSelectVisibility hidden={hidden}>{children}</ScanSelectVisibility>
    </Tabs.Content>
  );
}
