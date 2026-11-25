import { ScanCreateView } from '@/features/scans/create/ScanCreateView';
import { useScanCreate } from '@/features/scans/create/useScanCreate';
import './scan-workbench-v2.css';
import './scan-create-selection.css';
import '@/features/scans/scan-journey-motion.css';

export function ScanCreatePage({ demo = false }: { demo?: boolean }) {
  const view = useScanCreate(demo);
  return <ScanCreateView {...view} />;
}
