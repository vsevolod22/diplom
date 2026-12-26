import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { readChatConsent, saveChatConsent, subscribeChatConsent } from '@/shared/api/auth/chatConsent';
import {
  checkedConsent,
  consentPresentation,
  readFailure,
  revocationFailure,
  startCheck,
  type ConsentState,
  type RevocationResult,
} from './consentState';

export type ChatConsentRevocation = {
  generation: number;
  previousRevision: string;
  controller: AbortController;
  result: Promise<RevocationResult>;
};

export type ChatConsentOptions = {
  subject: string;
  disabled?: boolean;
  pendingRevocation?: RefObject<ChatConsentRevocation | null>;
  onLeaveRiskChange?: (generation: number | null) => void;
};

function useConsentCheck(
  subject: string,
  generation: number,
  operation: RefObject<ChatConsentRevocation | null>,
  setState: Dispatch<SetStateAction<ConsentState>>,
  onActionRemoved: () => void,
) {
  const read = useRef<AbortController | null>(null);
  const revokedRevision = useRef<string | null>(null);
  const refresh = useCallback(
    (reason?: 'conflict') => {
      read.current?.abort();
      const controller = new AbortController();
      read.current = controller;
      setState((previous) => startCheck(previous, reason));
      void readChatConsent(subject, controller.signal)
        .then(
          (consent) => {
            if (controller.signal.aborted) {
              return;
            }

            const next = checkedConsent(consent, revokedRevision.current);

            // Retain a completed PUT across remounts until a fresh GET confirms the revision changed.
            if (next.status !== 'revoke-error' && revokedRevision.current !== null) {
              revokedRevision.current = null;

              if (operation.current?.generation === generation) {
                operation.current = null;
              }
            }

            if (next.status === 'not-granted') {
              onActionRemoved();
            }

            setState(next);
          },
          (error: unknown) => {
            if (!controller.signal.aborted) {
              setState(readFailure(error));
            }
          },
        )
        .finally(() => {
          if (read.current === controller) {
            read.current = null;
          }
        });
    },
    [generation, operation, subject, setState, onActionRemoved],
  );

  return { read, revokedRevision, refresh };
}

export function useChatConsent(
  {
    subject,
    disabled,
    generation,
    pendingRevocation,
    onLeaveRiskChange,
  }: ChatConsentOptions & { generation: number },
  onActionRemoved: () => void,
) {
  const localRevocation = useRef<ChatConsentRevocation | null>(null);
  const operation = pendingRevocation ?? localRevocation;
  const existing = operation.current?.generation === generation ? operation.current : null;
  const [revocation, setRevocation] = useState(existing);
  const [state, setState] = useState<ConsentState>({ status: existing ? 'revoking' : 'initial' });
  const writing = useRef(Boolean(existing));
  const view = consentPresentation(state);
  const { action, pending } = view;
  useLayoutEffect(() => {
    onLeaveRiskChange?.(pending && action === 'revoke' ? generation : null);
  }, [action, generation, pending, onLeaveRiskChange]);

  const { read, revokedRevision, refresh } = useConsentCheck(
    subject,
    generation,
    operation,
    setState,
    onActionRemoved,
  );
  useLayoutEffect(() => {
    const unsubscribe = subscribeChatConsent((owner) => {
      if (owner === subject && !writing.current) {
        refresh();
      }
    });

    if (!writing.current) {
      refresh();
    }

    return () => {
      unsubscribe();
      read.current?.abort();

      // Only a page-owned write can survive the panel disappearing for a session check.
      if (!pendingRevocation) {
        operation.current?.controller.abort();
      }

      read.current = null;
    };
  }, [operation, pendingRevocation, subject, refresh, read]);

  useLayoutEffect(() => {
    if (!revocation) {
      return;
    }

    let active = true;
    void revocation.result.then((result) => {
      if (!active || revocation.controller.signal.aborted || operation.current !== revocation) {
        return;
      }

      writing.current = false;

      if (result === 'revoked') {
        revokedRevision.current = revocation.previousRevision;
        refresh();

        return;
      }

      operation.current = null;

      if (result === 'conflict') {
        refresh('conflict');
      } else {
        setState({ status: result === 'missing' ? 'missing' : 'revoke-error' });
      }
    });

    return () => {
      active = false;
    };
  }, [operation, refresh, revocation, revokedRevision]);

  function activate() {
    if (disabled || read.current || writing.current) {
      return;
    }

    if (view.error) {
      refresh();

      return;
    }

    if (state.status !== 'granted') {
      return;
    }

    const controller = new AbortController();
    const revision = state.revision;
    writing.current = true;
    setState({ status: 'revoking' });
    const result = saveChatConsent(subject, null, revision, controller.signal).then<
      RevocationResult,
      RevocationResult
    >(() => 'revoked', revocationFailure);
    const next = { generation, previousRevision: revision, controller, result };
    operation.current = next;
    setRevocation(next);
  }

  return { view, activate };
}
