import { useEffect, useState } from 'react';
import { scanUpdatedAgo } from '@/features/scans/scanProgressPresentation';

/** The label follows wall time without replacing queue start or wait duration. */
export function ScanUpdatedStatus({ updatedAt, history = false }: { updatedAt: string; history?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);

    return () => window.clearInterval(timer);
  }, [updatedAt]);
  const relative = scanUpdatedAgo(updatedAt, now);

  if (!relative) {
    return null;
  }

  return (
    <p className={history ? 'text-(--wb-muted)' : undefined}>
      {history ? 'История обновлена' : 'Обновлено'} <time dateTime={updatedAt}>{relative}</time>.
    </p>
  );
}
