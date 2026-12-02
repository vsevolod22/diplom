import { ScanShell } from '@/widgets/scan-shell';
import { ScanCreateView, useScanCreate } from '@/features/scan-create';
import './scan-workbench-v2.css';
import './scan-create-selection.css';
import '@/features/scans/scan-journey-motion.css';

export function ScanCreatePage({ demo = false }: { demo?: boolean }) {
  const view = useScanCreate(demo);
  return (
    <ScanShell demo={demo} compact>
      <ScanCreateView {...view} />
    </ScanShell>
  );
}
