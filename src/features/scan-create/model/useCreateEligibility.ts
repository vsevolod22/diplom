import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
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
export const ELIGIBILITY_DEBOUNCE_MS = 2_000;

type EligibilityPreview = {
  client: EligibilityClient;
  reference: string;
  checkIdentity: string;
  readyAt: number | null;
};

// Register the client lifecycle before countdown and saved-target hydration.
export function useCreateEligibility(
  subject: string | null,
  epoch: number,
  demo: boolean,
  resetSubmissionState: () => void,
) {
  const queryClient = useQueryClient();
  const [localEligibility, setLocalEligibility] = useState<ImageEligibility | null>(null);
  const [eligibilityBusy, setEligibilityBusy] = useState(false);
  const [eligibilityPending, setEligibilityPending] = useState(false);
  const [eligibilityRefresh, setEligibilityRefresh] = useState(0);
  const [eligibilityAccessError, setEligibilityAccessError] = useState<401 | 403 | null>(null);
  const [eligibilityWait, setEligibilityWait] = useState<ScanWait | null>(null);
  const [eligibilityError, setEligibilityError] = useState('');
  const [preflightStatus, setPreflightStatus] = useState<'failed' | 'recovered' | 'ready' | null>(null);
  const activeClient = useRef<EligibilityClient | null>(null);
  const latestPreview = useRef<EligibilityPreview | null>(null);
  const registryLimited = useRef(false);
  const blockAutomaticRegistryRetry = useCallback(() => {
    registryLimited.current = true;
  }, []);
  const invalidatePreview = useCallback(() => {
    latestPreview.current = null;
  }, []);
  const invalidateSelection = useCallback(() => {
    invalidatePreview();
    setPreflightStatus(null);
    setEligibilityError('');
  }, [invalidatePreview]);

  const client = useMemo(
    () =>
      subject && !demo
        ? new EligibilityClient(
            () => scanSession().subject === subject && scanSession().generation === epoch,
            (wait) => {
              invalidatePreview();
              setEligibilityWait(wait);
              setPreflightStatus('failed');
              setLocalEligibility((previous) => (previous ? { ...previous, eligible: false } : null));
            },
          )
        : null,
    [subject, epoch, demo, invalidatePreview],
  );
  useEffect(() => {
    activeClient.current = client;
    registryLimited.current = false;
    client?.activate();
    setEligibilityAccessError(null);
    setLocalEligibility(null);
    setEligibilityWait(null);
    setEligibilityError('');
    setPreflightStatus(null);
    resetSubmissionState();

    return () => {
      activeClient.current = null;
      invalidatePreview();
      client?.retire();
    };
  }, [client, invalidatePreview, resetSubmissionState]);

  const recordAccessDenial = useCallback(
    (status: 401 | 403, launch = false) => {
      invalidatePreview();

      if (launch) {
        client?.recordDenial(status);
      }

      setEligibilityAccessError(status);
      setPreflightStatus('failed');
      setLocalEligibility((previous) => (previous ? { ...previous, eligible: false } : null));
      setEligibilityError(status === 403 && !launch ? 'Нет доступа к сканированию.' : '');

      if (status !== 401) {
        return;
      }

      void requestBrowserSessionCheck(queryClient).then(() => {
        const { generation, subject: owner } = scanSession();

        if (activeClient.current !== client || generation !== epoch || owner !== subject) {
          return;
        }

        const session = queryClient.getQueryState<{ id: string }>(BROWSER_SESSION_QUERY_KEY);

        if (session?.status !== 'success' || session.isInvalidated || session.data?.id !== subject) {
          return;
        }

        client?.confirmSession();
        setEligibilityAccessError((previous) => (previous === 401 ? null : previous));
        setEligibilityError('Не удалось подтвердить доступ к сканированию.');
      });
    },
    [client, epoch, invalidatePreview, queryClient, subject],
  );

  const recordPreflightFailure = useCallback(
    (message: string) => {
      invalidatePreview();
      setLocalEligibility((previous) => (previous?.eligible ? { ...previous, eligible: false } : previous));
      setPreflightStatus('failed');
      setEligibilityError(message);
    },
    [invalidatePreview],
  );

  const publishPreview = useCallback(
    (result: ImageEligibility, checkIdentity: string, rechecked = false) => {
      registryLimited.current = result.failureDetail?.reason === 'REGISTRY_RATE_LIMITED';

      if (client && result.eligible && rechecked) {
        latestPreview.current = {
          client,
          reference: result.imageReference,
          checkIdentity,
          readyAt: Date.now(),
        };
      }

      setLocalEligibility(result);
      setPreflightStatus(result.eligible ? (rechecked ? 'recovered' : 'ready') : 'failed');
      setEligibilityError(
        result.failureDetail
          ? failureDetailMessage(result.failureDetail, 'preflight')
          : previewMessages[result.reason],
      );
    },
    [client],
  );

  const startPreview = useCallback(
    (reference: string | null, checkIdentity: string, restoredAttempt: boolean) => {
      invalidatePreview();
      setPreflightStatus(null);
      setEligibilityPending(false);
      setEligibilityError('');

      if (!client || !reference || !checkIdentity) {
        setLocalEligibility(null);
        setEligibilityBusy(false);

        return;
      }

      if (client.requiresExplicitRetry()) {
        setEligibilityBusy(false);
        setLocalEligibility(null);
        setPreflightStatus('failed');

        return;
      }

      if (restoredAttempt) {
        setEligibilityBusy(false);

        return;
      }

      if (registryLimited.current) {
        setLocalEligibility(null);
        setEligibilityBusy(false);
        recordPreflightFailure('Docker Hub ограничил предыдущую попытку. Время восстановления неизвестно.');

        return;
      }

      let mounted = true;
      const preview: EligibilityPreview = { client, reference, checkIdentity, readyAt: null };
      latestPreview.current = preview;
      const current = () =>
        mounted && scanSession().subject === subject && scanSession().generation === epoch;
      setEligibilityBusy(true);
      setLocalEligibility((previous) =>
        previous?.imageReference === reference ? { ...previous, eligible: false } : null,
      );
      const timer = window.setTimeout(async () => {
        try {
          const validate = (value: unknown) => {
            const result = eligibilitySchema.parse(value);

            if (
              result.imageReference !== reference ||
              (result.eligible && !result.allowedCheckSets.some((set) => set.join(',') === checkIdentity))
            ) {
              throw new Error('Eligibility identity mismatch');
            }

            return result;
          };
          const selectedChecks = checkIdentity.split(',');
          setEligibilityPending(true);
          const result = validate(await client.request(reference, selectedChecks, false, current));

          if (current() && latestPreview.current === preview) {
            if (result.eligible) {
              preview.readyAt = Date.now();
            }

            setEligibilityWait(null);
            publishPreview(result, checkIdentity);
          }
        } catch (reason) {
          if (!current()) {
            return;
          }

          if (reason instanceof ScanAccessError) {
            recordAccessDenial(reason.status);
            setLocalEligibility(null);
          } else if (reason instanceof ScanHttpError && reason.status === 429) {
            setLocalEligibility((previous) => (previous ? { ...previous, eligible: false } : null));
          } else {
            setLocalEligibility(null);
            recordPreflightFailure(
              imageFailureMessage(reason, 'preflight') ?? 'Не удалось проверить доступность.',
            );
          }
        } finally {
          if (current()) {
            setEligibilityPending(false);
            setEligibilityBusy(false);
          }
        }
      }, ELIGIBILITY_DEBOUNCE_MS);

      return () => {
        mounted = false;
        window.clearTimeout(timer);
      };
    },
    [client, subject, epoch, invalidatePreview, publishPreview, recordAccessDenial, recordPreflightFailure],
  );

  const refreshOnFocus = useCallback(() => {
    if (!registryLimited.current && client?.focusAllowed()) {
      invalidatePreview();
      setEligibilityRefresh((value) => value + 1);
    }
  }, [client, invalidatePreview]);

  const clearPreview = useCallback(() => {
    invalidateSelection();
    setLocalEligibility(null);
    setEligibilityBusy(false);
  }, [invalidateSelection]);

  function consumeReadyPreview(reference: string, checkIdentity: string) {
    const preview = latestPreview.current;
    invalidatePreview();
    setPreflightStatus((previous) => (previous === 'recovered' ? 'ready' : previous));

    if (
      !preview ||
      preview.readyAt === null ||
      preview.client !== activeClient.current ||
      preview.reference !== reference ||
      preview.checkIdentity !== checkIdentity
    ) {
      return false;
    }

    const age = Date.now() - preview.readyAt;

    return age >= 0 && age < PREVIEW_FRESHNESS_MS;
  }

  return {
    preview: { startPreview, refreshOnFocus, eligibilityRefresh },
    invalidateSelection,
    consumeReadyPreview,
    publishPreview,
    recordPreflightFailure,
    preflightStatus,
    requestFresh: client
      ? async (reference: string, checks: readonly string[], current: () => boolean) => {
          setEligibilityError('');
          const now = Date.now();
          setEligibilityWait((previous) => (previous && previous.until > now ? previous : null));
          const result = await client.retryAuthorization(
            reference,
            checks,
            (value) => {
              const fresh = eligibilitySchema.parse(value);

              if (fresh.imageReference !== reference) {
                throw new Error('Eligibility identity mismatch');
              }

              return fresh;
            },
            current,
          );

          if (current()) {
            setEligibilityWait(null);
            setEligibilityAccessError((previous) => (previous === 403 ? null : previous));
          }

          return result;
        }
      : null,
    localEligibility,
    eligibilityBusy,
    eligibilityPending,
    eligibilityAccessError,
    eligibilityError,
    eligibilityWait,
    clearPreview,
    recordAccessDenial,
    blockAutomaticRegistryRetry,
  };
}

// Register after hydration and the discovery owner's reset so it cannot discard the new preview.
export function useCreateEligibilityPreview(
  { startPreview, refreshOnFocus, eligibilityRefresh }: ReturnType<typeof useCreateEligibility>['preview'],
  reference: string | null,
  checkIdentity: string,
  restoredAttempt: boolean,
  submitting: RefObject<boolean>,
  manualRetryOnly: boolean,
) {
  useEffect(
    () => startPreview(reference, checkIdentity, restoredAttempt),
    [startPreview, reference, checkIdentity, eligibilityRefresh, restoredAttempt],
  );
  useEffect(() => {
    const refresh = () => {
      if (!manualRetryOnly && !restoredAttempt && !submitting.current) {
        refreshOnFocus();
      }
    };
    window.addEventListener('focus', refresh);

    return () => window.removeEventListener('focus', refresh);
  }, [manualRetryOnly, refreshOnFocus, restoredAttempt, submitting]);
}
