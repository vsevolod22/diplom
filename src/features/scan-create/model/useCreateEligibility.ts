import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { scanSession } from '@/shared/api/auth/scanSession';
import { EligibilityClient, type ScanWait } from '@/shared/api/scans/eligibilityClient';
import { ScanAccessError, ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import { eligibilitySchema, type ImageEligibility } from '../scanCreateSchema';
import { imageFailureMessage } from './imageFailureMessage';

// Register the client lifecycle before countdown and saved-target hydration.
export function useCreateEligibility(subject: string | null, epoch: number, demo: boolean, resetSubmissionState: () => void) {
  const [localEligibility, setLocalEligibility] = useState<ImageEligibility | null>(null);
  const [eligibilityBusy, setEligibilityBusy] = useState(false);
  const [eligibilityPending, setEligibilityPending] = useState(false);
  const [eligibilityRefresh, setEligibilityRefresh] = useState(0);
  const manualEligibilityRefresh = useRef(false);
  const [eligibilityAccessError, setEligibilityAccessError] = useState<401 | 403 | null>(null);
  const [recoveryApproval, setRecoveryApproval] = useState('');
  const [eligibilityWait, setEligibilityWait] = useState<ScanWait | null>(null);
  const [eligibilityError, setEligibilityError] = useState('');

  const client = useMemo(() => subject && !demo ? new EligibilityClient(
    () => scanSession().subject === subject && scanSession().generation === epoch, wait => {
      setEligibilityWait(wait);
      setLocalEligibility(previous => previous ? { ...previous, eligible: false } : null);
    }) : null, [subject, epoch, demo]);
  useEffect(() => {
    client?.activate();
    manualEligibilityRefresh.current = false;
    setEligibilityAccessError(null);
    setLocalEligibility(null);
    setEligibilityWait(null);
    setEligibilityError('');
    resetSubmissionState();
    return () => client?.retire();
  }, [client, resetSubmissionState]);

  const startPreview = useCallback((reference: string | null, checkIdentity: string, restoredAttempt: boolean) => {
    setRecoveryApproval('');
    setEligibilityPending(false);
    if (!client || !reference) {
      setLocalEligibility(null); setEligibilityBusy(false);
      return;
    }
    if (restoredAttempt && !manualEligibilityRefresh.current) {
      setEligibilityBusy(false);
      return;
    }
    let mounted = true;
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
        const manual = manualEligibilityRefresh.current;
        manualEligibilityRefresh.current = false;
        const selectedChecks = checkIdentity ? checkIdentity.split(',') : ['secret'];
        setEligibilityPending(true);
        const result = manual
          ? await client.retryAuthorization(reference, selectedChecks, validate, current)
          : validate(await client.request(reference, selectedChecks, false, current));
        if (current()) {
          setLocalEligibility(result); setEligibilityError('');
          if (manual && result.eligible) setRecoveryApproval(JSON.stringify([epoch, reference, checkIdentity]));
          setEligibilityAccessError(previous => manual && previous === 403 ? null : previous);
        }
      } catch (reason) {
        if (!current()) return;
        if (reason instanceof ScanAccessError) setEligibilityAccessError(reason.status);
        if (reason instanceof ScanHttpError && reason.status === 429) {
          setLocalEligibility(previous => previous ? { ...previous, eligible: false } : null);
        } else {
          setLocalEligibility(null);
          setEligibilityError(imageFailureMessage(reason) ?? (reason instanceof ScanAccessError ? reason.status === 401 ? 'Сессия недействительна. Войдите заново.' : 'Аккаунту не выдан доступ к сканированию.' : 'Не удалось проверить доступность. Повторите проверку вручную.'));
        }
      } finally {
        if (current()) {
          setEligibilityPending(false);
          setEligibilityBusy(false);
        }
      }
    }, 150);
    return () => { mounted = false; window.clearTimeout(timer); };
  }, [client, subject, epoch]);

  const refreshOnFocus = useCallback(() => {
    if (client?.focusAllowed()) setEligibilityRefresh(value => value + 1);
  }, [client]);

  const clearPreview = useCallback(() => setLocalEligibility(null), []);
  const clearPreviewBusy = useCallback(() => setEligibilityBusy(false), []);

  function recordAccessDenial(status: 401 | 403) {
    setEligibilityAccessError(status);
    setLocalEligibility(previous => previous ? { ...previous, eligible: false } : null);
  }

  function retryEligibility() {
    if (eligibilityBusy || eligibilityAccessError === 401) return false;
    manualEligibilityRefresh.current = true;
    setEligibilityBusy(true);
    setLocalEligibility(previous => previous ? { ...previous, eligible: false } : null);
    setEligibilityWait(null);
    setEligibilityRefresh(value => value + 1);
    return true;
  }

  return {
    preview: { startPreview, refreshOnFocus, eligibilityRefresh },
    requestFresh: client ? (reference: string, checks: readonly string[], current: () => boolean) =>
      client.request(reference, checks, true, current) : null,
    localEligibility, eligibilityBusy, eligibilityPending, eligibilityAccessError, eligibilityError, eligibilityWait, recoveryApproval,
    clearPreview, clearPreviewBusy, recordAccessDenial, retryEligibility,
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
