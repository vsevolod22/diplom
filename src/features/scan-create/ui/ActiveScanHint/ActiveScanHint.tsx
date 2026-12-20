import { useId, useLayoutEffect, useRef, useState } from 'react';

import { useLiveScanSession } from '@/features/scans/liveScanContext';
import type { ScanCheck, ScanTransport } from '@/shared/api/scans/scanTransport';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { Button } from '@/shared/ui/actions/Button';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { activeScanTarget, findActiveScan } from '../../findActiveScan';
import type { ImageEligibility } from '../../scanCreateSchema';

const LOOKUP_TIMEOUT_MS = 10_000;
type Match = NonNullable<Awaited<ReturnType<typeof findActiveScan>>>;
type Result = 'idle' | 'loading' | 'unconfirmed' | 'error' | 'timeout' | Match;
type PendingLookup = { controller: AbortController; deadline: number };

export function ActiveScanHint({
  image,
  checks,
  eligibility,
  busy = false,
}: {
  image: string;
  checks: readonly ScanCheck[];
  eligibility: ImageEligibility | null;
  busy?: boolean;
}) {
  const live = useLiveScanSession();
  const target = activeScanTarget(image, checks, eligibility);

  if (
    !target ||
    live?.transport.kind !== 'live' ||
    !live.transport.capabilities.list ||
    !live.transport.listPage
  ) {
    return null;
  }

  return (
    <Lookup
      key={JSON.stringify([live.scope, target.image, target.profile, target.platform, target.checks])}
      target={target}
      transport={live.transport}
      busy={busy}
    />
  );
}

function Lookup({
  target,
  transport,
  busy,
}: {
  target: NonNullable<ReturnType<typeof activeScanTarget>>;
  transport: Pick<ScanTransport, 'listPage' | 'get'>;
  busy: boolean;
}) {
  const [result, setResult] = useState<Result>('idle');
  const pending = useRef<PendingLookup | null>(null);
  const statusId = useId();
  useLayoutEffect(() => {
    if (busy) {
      setResult('idle');

      return;
    }

    return () => {
      const request = pending.current;
      pending.current = null;

      if (!request) {
        return;
      }

      window.clearTimeout(request.deadline);
      request.controller.abort();
    };
  }, [busy]);

  async function check() {
    if (busy || pending.current) {
      return;
    }

    const controller = new AbortController();
    const deadline = window.setTimeout(() => {
      pending.current = null;
      controller.abort();
      setResult('timeout');
    }, LOOKUP_TIMEOUT_MS);
    pending.current = { controller, deadline };
    setResult('loading');
    try {
      const match = await findActiveScan(transport, target, controller.signal);

      if (!controller.signal.aborted) {
        setResult(match ?? 'unconfirmed');
      }
    } catch {
      if (!controller.signal.aborted) {
        setResult('error');
      }
    } finally {
      if (pending.current?.controller === controller) {
        window.clearTimeout(deadline);
        pending.current = null;
      }
    }
  }

  const showHistoryLink = result === 'error' || result === 'timeout' || result === 'unconfirmed';

  return (
    <div className="grid min-w-0 gap-2">
      <Button
        type="button"
        variant="secondary"
        className="scan-create-page__refresh max-w-full justify-self-start text-sm"
        disabled={busy}
        aria-disabled={result === 'loading' || undefined}
        aria-describedby={statusId}
        onClick={check}
      >
        Найти активный запуск
      </Button>
      <InlineStatus id={statusId} className="workbench-v2__help">
        {busy || result === 'idle'
          ? ''
          : result === 'loading'
            ? 'Ищем в истории…'
            : result === 'error'
              ? 'Не удалось загрузить историю.'
              : result === 'timeout'
                ? 'Время поиска истекло.'
                : result === 'unconfirmed'
                  ? 'На первой странице истории не найден активный запуск для этого образа и набора проверок.'
                  : `Такая проверка ${result.state === 'queued' ? 'в очереди' : 'выполняется'}.`}
      </InlineStatus>
      {typeof result === 'object' && (
        <WorkbenchLink to={`/scans/${encodeURIComponent(result.scanId)}`}>
          Открыть найденную проверку
        </WorkbenchLink>
      )}
      {showHistoryLink && <WorkbenchLink to="/scans">Открыть список проверок</WorkbenchLink>}
    </div>
  );
}
