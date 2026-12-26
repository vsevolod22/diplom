import { useRef, useState } from 'react';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { isWatchScanId, sbomWatchStatus, useSbomWatch } from '../../scanSbomWatch';
import { RemoveSbomWatchDialog } from '../RemoveSbomWatchDialog/RemoveSbomWatchDialog';
import { changeSbomWatch } from '../changeSbomWatch';

export function ScanSbomWatchToggle({ owner, status }: { owner: string; status: ScanStatus }) {
  const scanId = status.scanId;
  const marked = useSbomWatch(owner)?.includes(scanId) ?? false;
  const trigger = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState(false);
  const canMark = sbomWatchStatus(status) === 'waiting';

  if (!isWatchScanId(scanId) || (!canMark && !marked)) {
    return null;
  }

  function changeWatch() {
    changeSbomWatch(owner, scanId, { source: 'detail', marked: !marked });
    setConfirming(false);
  }

  return (
    <div className="grid justify-items-start gap-2">
      <GuardedButton
        ref={trigger}
        variant="secondary"
        aria-pressed={canMark ? marked : undefined}
        aria-haspopup={canMark ? undefined : 'dialog'}
        onClick={canMark ? changeWatch : () => setConfirming(true)}
      >
        {canMark ? 'Жду SBOM' : 'Снять отметку «Жду SBOM»'}
      </GuardedButton>
      <RemoveSbomWatchDialog
        open={confirming && marked && !canMark}
        onOpenChange={setConfirming}
        onConfirm={changeWatch}
        trigger={trigger}
      />
    </div>
  );
}
