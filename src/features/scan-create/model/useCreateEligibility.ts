import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BROWSER_SESSION_QUERY_KEY, requestBrowserSessionCheck } from '@/shared/api/auth/readBrowserSession';
import { scanSession } from '@/shared/api/auth/scanSession';
import { EligibilityClient, type ScanWait } from '@/shared/api/scans/eligibilityClient';
import { ScanAccessError, ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import { eligibilitySchema, failureDetailMessage, type ImageEligibility } from '../scanCreateSchema';
import { imageFailureMessage } from './imageFailureMessage';

const previewMessages: Record<ImageEligibility['reason'], string> = {
  READY: '',
  UNSUPPORTED_SCAN: 'Образ или набор проверок не поддерживается.',
  SCANNER_UNAVAILABLE: 'Сканер недоступен.',
  DB_UNAVAILABLE: 'База уязвимостей недоступна.',
};
const PREVIEW_FRESHNESS_MS = 30_000;

type EligibilityPreview = {
  client: EligibilityClient;
  reference: string;
  checkIdentity: string;
  readyAt: number | null;
};

// Register the client lifecycle before countdown and saved-target hydration.
export function useCreateEligibility(subject: string | null, epoch: number, demo: boolean, resetSubmissionState: () => void) {
  const queryClient = useQueryClient();
  const [localEligibility, setLocalEligibility] = useState<ImageEligibility | null>(null);
  const [eligibilityBusy, setEligibilityBusy] = useState(false);
  const [eligibilityPending, setEligibilityPending] = useState(false);
  const [eligibilityRefresh, setEligibilityRefresh] = useState(0);
  const [eligibilityAccessError, setEligibilityAccessError] = useState<401 | 403 | null>(null);
  const [eligibilityWait, setEligibilityWait] = useState<ScanWait | null>(null);
  const [eligibilityError, setEligibilityError] = useState('');
  const activeClient = useRef<EligibilityClient | null>(null);
  const latestPreview = useRef<EligibilityPreview | null>(null);
  const invalidatePreview = useCallback(() => { latestPreview.current = null; }, []);

  const client = useMemo(() => subject && !demo ? new EligibilityClient(
    () => scanSession().subject === subject && scanSession().generation === epoch, wait => {
      invalidatePreview();
      setEligibilityWait(wait);
      setLocalEligibility(previous => previous ? { ...previous, eligible: false } : null);
    }) : null, [subject, epoch, demo, invalidatePreview]);
  useEffect(() => {
    activeClient.current = client;
    client?.activate();
    setEligibilityAccessError(null);
    setLocalEligibility(null);
    setEligibilityWait(null);
    setEligibilityError('');
    resetSubmissionState();
    return () => {
      activeClient.current = null;
      invalidatePreview();
      client?.retire();
    };
  }, [client, invalidatePreview, resetSubmissionState]);

  const recordAccessDenial = useCallback((status: 401 | 403) => {
    invalidatePreview();
    setEligibilityAccessError(status);
    setLocalEligibility(previous => previous ? { ...previous, eligible: false } : null);
    setEligibilityError(status === 403 ? 'Нет доступа к сканированию.' : '');
    if (status !== 401) return;

    void requestBrowserSessionCheck(queryClient).then(() => {
      const { generation, subject: owner } = scanSession();
      if (activeClient.current !== client || generation !== epoch || owner !== subject) return;
      const session = queryClient.getQueryState<{ id: string }>(BROWSER_SESSION_QUERY_KEY);
      if (session?.status !== 'success' || session.isInvalidated || session.data?.id !== subject) return;
      client?.confirmSession();
      setEligibilityAccessError((previous) => previous === 401 ? null : previous);
      setEligibilityError('Не удалось подтвердить доступ к сканированию.');
    });
  }, [client, epoch, invalidatePreview, queryClient, subject]);

  const startPreview = useCallback((reference: string | null, checkIdentity: string, restoredAttempt: boolean) => {
    invalidatePreview();
    setEligibilityPending(false);
    setEligibilityError('');
    if (!client || !reference) {
      setLocalEligibility(null); setEligibilityBusy(false);
      return;
    }
    if (restoredAttempt) {
      setEligibilityBusy(false);
      return;
    }
    let mounted = true;
    const preview: EligibilityPreview = { client, reference, checkIdentity, readyAt: null };
    latestPreview.current = preview;
    const current = () => mounted && scanSession().subject === subject && scanSession().generation === epoch;
    setEligibilityBusy(true);
    setLocalEligibility(previous => previous?.imageReference === reference ? { ...previous, eligible: false } : null);
    const timer = window.setTimeout(async () => {
      try {
        const validate = (value: unknown) => {
          const result = eligibilitySchema.parse(value);
          if (result.imageReference !== reference || result.eligible &&
            !result.allowedCheckSets.some(set => set.join(',') === (checkIdentity || 'secret'))) throw new Error('Eligibility identity mismatch');
          return result;
        };
        const selectedChecks = checkIdentity ? checkIdentity.split(',') : ['secret'];
        setEligibilityPending(true);
        const result = validate(await client.request(reference, selectedChecks, false, current));
        if (current()) {
          if (result.eligible) preview.readyAt = Date.now();
          setEligibilityWait(null);
          setLocalEligibility(result);
          setEligibilityError(result.failureDetail ? failureDetailMessage(result.failureDetail) : previewMessages[result.reason]);
        }
      } catch (reason) {
        if (!current()) return;
        if (reason instanceof ScanAccessError) {
          recordAccessDenial(reason.status);
          setLocalEligibility(null);
        } else if (reason instanceof ScanHttpError && reason.status === 429) {
          setLocalEligibility(previous => previous ? { ...previous, eligible: false } : null);
        } else {
          setLocalEligibility(null);
          setEligibilityError(imageFailureMessage(reason) ?? 'Не удалось проверить доступность.');
        }
      } finally {
        if (current()) {
          setEligibilityPending(false);
          setEligibilityBusy(false);
        }
      }
    }, 150);
    return () => { mounted = false; window.clearTimeout(timer); };
  }, [client, subject, epoch, invalidatePreview, recordAccessDenial]);

  const refreshOnFocus = useCallback(() => {
    if (client?.focusAllowed()) {
      invalidatePreview();
      setEligibilityRefresh(value => value + 1);
    }
  }, [client, invalidatePreview]);

  const clearPreview = useCallback(() => {
    invalidatePreview();
    setLocalEligibility(null);
    setEligibilityBusy(false);
    setEligibilityError('');
  }, [invalidatePreview]);

  function consumeReadyPreview(reference: string, checkIdentity: string) {
    const preview = latestPreview.current;
    invalidatePreview();
    if (!preview || preview.readyAt === null || preview.client !== activeClient.current ||
      preview.reference !== reference || preview.checkIdentity !== checkIdentity) return false;
    const age = Date.now() - preview.readyAt;
    return age >= 0 && age < PREVIEW_FRESHNESS_MS;
  }

  return {
    preview: { startPreview, refreshOnFocus, eligibilityRefresh },
    invalidatePreview, consumeReadyPreview,
    requestFresh: client ? async (reference: string, checks: readonly string[], current: () => boolean) => {
      setEligibilityError('');
      const result = await client.retryAuthorization(reference, checks, (value) => {
        const fresh = eligibilitySchema.parse(value);
        if (fresh.imageReference !== reference) throw new Error('Eligibility identity mismatch');
        return fresh;
      }, current);
      if (current()) {
        setEligibilityWait(null);
        setEligibilityAccessError((previous) => previous === 403 ? null : previous);
      }
      return result;
    } : null,
    localEligibility, eligibilityBusy, eligibilityPending, eligibilityAccessError, eligibilityError, eligibilityWait,
    clearPreview, recordAccessDenial,
  };
}

// Register preview and focus after hydration and before the discovery owner's reset.
export function useCreateEligibilityPreview(
  { startPreview, refreshOnFocus, eligibilityRefresh }: ReturnType<typeof useCreateEligibility>['preview'],
  reference: string | null,
  checkIdentity: string,
  restoredAttempt: boolean,
) {
  useEffect(() => startPreview(reference, checkIdentity, restoredAttempt), [startPreview, reference, checkIdentity, eligibilityRefresh, restoredAttempt]);
  useEffect(() => {
    const refresh = () => { if (!restoredAttempt) refreshOnFocus(); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refreshOnFocus, restoredAttempt]);
}
