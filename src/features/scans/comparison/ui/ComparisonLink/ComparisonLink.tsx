import { useContext, useEffect, useRef, type ComponentProps } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useNavigationType } from 'react-router-dom';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { ComparisonVisit } from '../../model/useComparisonState';

export function ComparisonLink({
  returnId,
  ...props
}: ComponentProps<typeof WorkbenchLink> & { returnId: string }) {
  const link = useRef<HTMLAnchorElement>(null);
  const visit = useContext(ComparisonVisit);
  const client = useContext(QueryClientContext);
  const navigation = useNavigationType();

  useEffect(() => {
    if (!visit || !client || navigation !== 'POP') {
      return;
    }

    const key = [...visit, 'return-link'];
    const saved = client.getQueryData<{ id: string; top: number }>(key);

    if (saved?.id !== returnId) {
      return;
    }

    const frame = requestAnimationFrame(() => {
      client.removeQueries({ queryKey: key, exact: true });
      const active = document.activeElement;

      if (!link.current || (active !== document.body && active?.id !== 'site-content')) {
        return;
      }

      link.current.focus({ preventScroll: true });
      const top = Math.max(0, Math.min(saved.top, window.innerHeight - link.current.offsetHeight));
      window.scrollBy({ top: link.current.getBoundingClientRect().top - top, behavior: 'instant' });
    });

    return () => cancelAnimationFrame(frame);
  }, [client, navigation, returnId, visit]);

  return (
    <WorkbenchLink
      {...props}
      ref={link}
      onClick={(event) => {
        if (!visit || event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
          return;
        }

        client?.setQueryData([...visit, 'return-link'], {
          id: returnId,
          top: event.currentTarget.getBoundingClientRect().top,
        });
      }}
    />
  );
}
