import { ScanCreateView, useScanCreate } from '@/features/scan-create';
import { ScanShell } from '@/widgets/scan-shell';
import { ScanSourceNavigation } from './ScanSourceNavigation/ScanSourceNavigation';
import './scan-workbench-v2.css';
import './scan-create-selection.css';
import '@/features/scans/scan-journey-motion.css';

export function ScanCreatePage({ demo = false }: { demo?: boolean }) {
  const view = useScanCreate(demo);
  return (
    <ScanShell demo={demo} compact>
      <ScanCreateView
        {...view}
        sourceNavigation={!demo && import.meta.env.VITE_GITHUB_SCAN_ENABLED === 'true' ? (
          <ScanSourceNavigation source="image" />
        ) : null}
      />
    </ScanShell>
  );
}
