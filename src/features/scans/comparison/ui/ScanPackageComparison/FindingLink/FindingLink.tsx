import type { ReactNode } from 'react';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import type { VulnRow } from '../../../analysis';
import { findingTarget } from '../packageEvidence';

type Props = {
  row: VulnRow;
  report: string;
  label: string;
  children: ReactNode;
};

export function FindingLink({ row, report, label, children }: Props) {
  const target = findingTarget(report, row);

  if (!target) {
    return children;
  }

  return (
    <WorkbenchLink to={target} aria-label={label}>
      {children}
    </WorkbenchLink>
  );
}
