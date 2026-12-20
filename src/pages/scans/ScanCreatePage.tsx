import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { ArchiveUpload } from '@/features/archive-upload';
import { repeatImageId, ScanCreateView, useScanCreate } from '@/features/scan-create';
import { getStatusSnapshotGuard, scanStatusQueryKey, statusQueryOptions } from '@/features/scan-status';
import { useLiveScanSession, type LiveContext } from '@/features/scans/liveScanContext';
import { ScanShell } from '@/widgets/scan-shell';
import { ScanSourceNavigation } from './ScanSourceNavigation/ScanSourceNavigation';
import { useHomeEntryScroll } from './useHomeEntryScroll';
import './scan-workbench-v2.css';
import './scan-create-selection.css';
import '@/features/scans/scan-journey-motion.css';

export function ScanCreatePage({ demo = false }: { demo?: boolean }) {
  useHomeEntryScroll();
  const live = useLiveScanSession();
  const { search, state } = useLocation();
  const client = useQueryClient();
  const [id] = useState(() => {
    const repeat = demo ? null : repeatImageId(search);

    if (!repeat || !live) {
      return null;
    }

    // A same-tab link comes from an already verified report. A copied URL
    // or a new tab must first load that report under the current session.
    const cached = client.getQueryState(scanStatusQueryKey(false, live.scope, repeat));

    if (state?.repeatImageScan === repeat && cached?.status === 'success' && !cached.isInvalidated) {
      return null;
    }

    return repeat;
  });

  if (id && live) {
    return <RepeatForm key={JSON.stringify(live.scope)} live={live} id={id} />;
  }

  return <CreateForm demo={demo} />;
}

function RepeatForm({ live, id }: { live: LiveContext; id: string }) {
  const queryClient = useQueryClient();
  const scanQueryKey = scanStatusQueryKey(false, live.scope, id);
  const [snapshotGuard] = useState(() => getStatusSnapshotGuard(queryClient, scanQueryKey, id));
  const scan = useQuery({
    ...statusQueryOptions({
      queryClient,
      scanQueryKey,
      scanId: id,
      transport: live.transport,
      snapshotGuard,
      demo: false,
      enabled: true,
    }),
    refetchOnMount: 'always',
    refetchInterval: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  if (!scan.isFetchedAfterMount) {
    return (
      <ScanShell demo={false} compact>
        <p role="status">Загружаем параметры проверки…</p>
      </ScanShell>
    );
  }

  return <CreateForm demo={false} />;
}

function CreateForm({ demo }: { demo: boolean }) {
  const live = useLiveScanSession();
  const { imageHandoffMarker, prepareImageHandoff, ...view } = useScanCreate(demo);
  const sources =
    !demo && import.meta.env.VITE_GITHUB_SCAN_ENABLED === 'true' ? (
      <ScanSourceNavigation
        source="image"
        handoffMarker={imageHandoffMarker}
        onImageToGitHub={prepareImageHandoff}
      />
    ) : null;

  return (
    <ScanShell demo={demo} compact>
      <ScanCreateView
        {...view}
        sourceNavigation={
          !demo && live ? (
            <div className="archive-upload-sources">
              {sources}
              <ArchiveUpload scope={live.scope} disabled={view.busy} />
            </div>
          ) : (
            sources
          )
        }
      />
    </ScanShell>
  );
}
