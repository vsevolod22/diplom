import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { scanSession } from '@/shared/api/auth/scanSession';
import {
  isUnconfirmedCreate,
  readPendingCreateIntent,
  subscribeLateCreateReceipt,
  type PendingCreateIntent,
} from '@/shared/api/scans/pendingCreateIntent';
import type { FormValues } from '../scanCreateSchema';
import {
  createImageScanHandoffMarker,
  discardImageScanDraftForTarget,
  parseImageScanDraft,
  readImageScanDraft,
  readImageScanHandoffMarker,
  type ImageScanDraft,
} from './imageScanDraft';
import { readRepeatSelection, repeatImageId } from './repeatImageScan';
import { checksFromIdentity, type ScanFormSelection } from './scanFormSelection';

// An uncertain launch takes precedence even over an explicit repeat or a draft.
export function intentForEntry(
  pending: PendingCreateIntent | null,
  repeatId: string | null,
  draft: ImageScanDraft | null,
) {
  return pending && (repeatId || draft) && !isUnconfirmedCreate(pending) ? null : pending;
}

export function selectionForEntry(
  intent: PendingCreateIntent | null,
  repeat: FormValues | null,
  draft: ImageScanDraft | null,
): FormValues | null {
  if (intent) {
    return { imageReference: intent.target, checks: checksFromIdentity(intent.checks) };
  }

  if (repeat) {
    return { imageReference: repeat.imageReference, checks: repeat.checks };
  }

  return draft && { imageReference: draft.target, checks: draft.checks };
}

export function useScanCreateEntry(demo: boolean, live: LiveContext | null) {
  const subject = live?.scope[2] ?? null;
  const epoch = live?.scope[1] ?? -1;
  const sessionIdentity = live?.scope.join(':') ?? '';
  const client = useQueryClient();
  const { state, search, key } = useLocation();
  const navigationType = useNavigationType();
  const returnKey = [...(live?.scope ?? ['demo', scanSession().generation]), 'image-form-return', key];

  // Capture the entry once even if the active source is clicked again. Later
  // return snapshots still belong to the current router key and session.
  const [initial] = useState(() => {
    const repeatId = demo
      ? null
      : (repeatImageId(search) ??
        (typeof state?.repeatImageScan === 'string' ? (state.repeatImageScan as string) : null));
    const back = navigationType === 'POP' ? parseImageScanDraft(client.getQueryData(returnKey)) : null;
    const draft =
      back ??
      (demo || repeatId ? null : readImageScanDraft(subject, epoch, readImageScanHandoffMarker(state)));
    const pending = demo ? null : readPendingCreateIntent({ subject, generation: epoch });
    const intent = intentForEntry(pending, repeatId, draft);
    const repeat =
      repeatId && live && !intent && !draft ? readRepeatSelection(client, live.scope, repeatId) : null;

    return {
      sessionIdentity,
      repeatId,
      repeat,
      draft,
      intent,
      incomingReturnKey: navigationType === 'POP' && draft ? returnKey : null,
      handoffMarker: createImageScanHandoffMarker(),
    };
  });
  const { incomingReturnKey, repeatId, handoffMarker, draft: initialDraft, intent: initialIntent } = initial;
  useEffect(() => {
    if (incomingReturnKey) {
      client.removeQueries({ queryKey: incomingReturnKey, exact: true });
    }
  }, [client, incomingReturnKey]);

  const sameOwner = initial.sessionIdentity === sessionIdentity;
  const repeat = sameOwner ? initial.repeat : null;
  const defaultValues: FormValues = selectionForEntry(initialIntent, repeat, initialDraft) ?? {
    imageReference: '',
    checks: ['secret'],
  };

  return {
    owner: { demo, subject, epoch, sessionIdentity },
    repeatId,
    repeat,
    initialDraft,
    ownerDraft: sameOwner ? initialDraft : null,
    initialIntent,
    defaultValues,
    handoffMarker,
    rememberReturn(draft: ImageScanDraft) {
      client.setQueryData(returnKey, draft);
    },
    clearDraft(target: string) {
      client.removeQueries({ queryKey: returnKey, exact: true });

      if (!demo && subject) {
        discardImageScanDraftForTarget(subject, epoch, target);
      }
    },
  };
}

export type ScanCreateEntry = ReturnType<typeof useScanCreateEntry>;

function repeatNotice(
  { initialIntent, initialDraft, repeat, repeatId }: ScanCreateEntry,
  recovering: boolean,
  previousReport: string | undefined,
) {
  if (previousReport) {
    return 'Предыдущий запуск подтверждён.';
  }

  if (recovering && initialIntent) {
    return isUnconfirmedCreate(initialIntent)
      ? 'Результат предыдущего запуска неизвестен. Проверьте историю.'
      : 'Восстановлены адрес и набор проверок после отказа в запуске.';
  }

  if (initialDraft) {
    return undefined;
  }

  if (repeat) {
    return 'Из отчёта перенесены адрес и набор проверок. Проверьте выбор и запустите проверку.';
  }

  return repeatId ? 'Параметры отчёта недоступны. Выберите образ и проверки заново.' : undefined;
}

export function useCreateReceipt(
  entry: ScanCreateEntry,
  { imageReference, eligibilityReference, checkIdentity }: ScanFormSelection,
  recovering: boolean,
) {
  const { demo, subject, epoch } = entry.owner;
  const acceptedId = useSyncExternalStore(subscribeLateCreateReceipt, () =>
    demo || !eligibilityReference || !checkIdentity
      ? undefined
      : readPendingCreateIntent(
          { subject, generation: epoch },
          { target: eligibilityReference, checks: checkIdentity },
        )?.acceptedScanId,
  );
  const { repeat } = entry;
  const previousReport =
    repeat?.imageReference === imageReference && repeat.checks.join(',') === checkIdentity
      ? undefined
      : acceptedId;

  return { previousReport, repeatNotice: repeatNotice(entry, recovering, previousReport) };
}
