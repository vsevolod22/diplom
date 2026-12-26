import { useCallback, useState } from 'react';
import type {
  RuntimeConsent,
  RuntimeMode,
  RuntimeTarget,
  RuntimeTransport,
} from '../../../../shared/api/scans/runtimeTransport';
import type { CurrentAction, useRuntimeActions } from './useRuntimeActions';

const newKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, '0')).join('');

type Options = {
  targets: readonly RuntimeTarget[];
  transport: RuntimeTransport;
  run: ReturnType<typeof useRuntimeActions>['run'];
  refresh: (current: CurrentAction) => Promise<void>;
};

export function useRuntimeForm({ targets, transport, run, refresh }: Options) {
  const [targetId, setTarget] = useState('');
  const [mode, setMode] = useState<RuntimeMode>('imported-historical');
  const [consent, setConsent] = useState<RuntimeConsent | null>(null);
  const [input, setInput] = useState('');
  const [intentKey, setIntentKey] = useState<string | null>(null);
  const selected = targets.find((target) => target.targetId === targetId);

  const clearConsent = useCallback(() => {
    setConsent(null);
    setIntentKey(null);
  }, []);
  const clearInput = useCallback(() => setInput(''), []);
  const resetScope = useCallback(() => {
    setTarget('');
    setMode('imported-historical');
  }, []);

  function changeInput(value: string) {
    setInput(value);
    setIntentKey(null);
  }

  function confirmScope() {
    return run(async (current) => {
      const granted = await transport.consent(targetId, mode, selected);

      if (!current()) {
        return;
      }

      setConsent(granted);
      setIntentKey(null);
    });
  }

  function revokeConsent() {
    return run(async (current) => {
      if (!consent) {
        return;
      }

      await transport.revoke(consent.consentId);

      if (!current()) {
        return;
      }

      clearConsent();
      clearInput();
      await refresh(current);
    });
  }

  function submitRequest() {
    if (!consent) {
      return null;
    }

    const key = intentKey ?? newKey();
    setIntentKey(key);

    if (new TextEncoder().encode(input).length > 65536) {
      throw new Error('INVALID_RUNTIME_INPUT');
    }

    return mode === 'imported-historical'
      ? transport.submitImport(key, input)
      : transport.submitCapture(key, consent);
  }

  return {
    fields: { targets, selected, targetId, mode, consent, input },
    clearConsent,
    clearInput,
    resetScope,
    setMode,
    setTarget,
    changeInput,
    confirmScope,
    revokeConsent,
    submitRequest,
  };
}

export type RuntimeFormFields = ReturnType<typeof useRuntimeForm>['fields'];
