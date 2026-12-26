import { useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { useHistoryVisitState } from '@/features/scan-history';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanSummary, ScanTransport } from '@/shared/api/scans/scanTransport';
import {
  isImpactStale,
  prepareImpactRequest,
  type ImpactDraft,
  type ImpactError,
  type ImpactRequest,
} from './impactRequest';
import { checkImpactTargets, indexImpactHistory, type ImpactGroups } from './scanPackageImpactModel';

export type ImpactSession = {
  scans: readonly ScanSummary[];
  complete: boolean;
  transport: ScanTransport;
  scope: readonly unknown[];
};
type ReadyFeedback = { kind: 'ready'; request: ImpactRequest; groups: ImpactGroups };
type Feedback = ImpactError | { kind: 'loading' | 'failed'; request: ImpactRequest };

function failureMessage(error: unknown) {
  if (!(error instanceof ScanAccessError)) {
    return 'Не удалось проверить сохранённые отчёты. Попробуйте ещё раз.';
  }

  return error.status === 401
    ? 'Сессия больше не действует. Войдите заново, чтобы проверить пакет.'
    : 'Нет доступа к сохранённым отчётам. Результаты не показаны.';
}

function cancelPending(pending: { current: AbortController | null }) {
  pending.current?.abort();
  pending.current = null;
}

export function usePackageImpact({ scans, complete, transport, scope }: ImpactSession) {
  const [draft, setDraft] = useHistoryVisitState<ImpactDraft>(scope, 'impact-draft', {
    expanded: true,
    area: null,
    images: '',
    ecosystem: '',
    name: '',
    version: '',
  });
  const { area } = draft;
  const [lastResult, setLastResult] = useHistoryVisitState<ReadyFeedback | null>(
    scope,
    'impact-result',
    null,
  );
  const [transient, setFeedback] = useState<Feedback | null>(null);
  const feedback = transient ?? lastResult;
  const pending = useRef<AbortController | null>(null);
  const imageField = useRef<HTMLTextAreaElement>(null);
  const previousTransport = useRef(transport);
  const history = useMemo(() => indexImpactHistory(area ? scans : []), [area, scans]);

  useLayoutEffect(() => {
    if (previousTransport.current !== transport) {
      previousTransport.current = transport;
      setFeedback(null);
      setLastResult(null);
    }

    return () => cancelPending(pending);
  }, [setLastResult, transport]);

  function clear() {
    cancelPending(pending);
    setFeedback(null);
    setLastResult(null);
  }

  function editDraft(changes: Partial<ImpactDraft>) {
    setDraft((current) => ({ ...current, ...changes }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending.current) {
      return;
    }

    const prepared = prepareImpactRequest(event.currentTarget, area, history, complete);

    if ('field' in prepared) {
      const field = prepared.field === 'images' ? imageField.current : null;
      const group = field?.closest('details');

      if (group) {
        group.open = true;
      }

      setFeedback(prepared);
      field?.focus();

      return;
    }

    const { request } = prepared;
    const controller = new AbortController();
    pending.current = controller;
    setLastResult(null);
    setFeedback({ kind: 'loading', request });
    try {
      const groups = await checkImpactTargets(transport, request.targets, request.query, controller.signal);

      if (!controller.signal.aborted) {
        setLastResult({ kind: 'ready', request, groups });
        setFeedback(null);
      }
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }

      const message = failureMessage(error);
      setFeedback({ kind: 'failed', request });
      toast.error(message);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
      }
    }
  }

  const request = feedback && 'request' in feedback ? feedback.request : null;
  const error = feedback?.kind === 'invalid' ? feedback : null;
  const loading = feedback?.kind === 'loading';
  const result = feedback?.kind === 'ready' ? feedback : null;
  const stale = result !== null && isImpactStale(result.request, area, history, complete);

  return {
    draft,
    editDraft,
    imageField,
    clear,
    submit,
    error,
    loading,
    result,
    stale,
    releaseDraft: request?.area === 'release' ? request : null,
    history,
  };
}
