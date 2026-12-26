import { useCallback, useRef, useState } from 'react';

const errors: Record<string, string> = {
  RUNTIME_UNAVAILABLE: 'Runtime-хранилище или raw ingress ещё не подключены оператором.',
  NOT_AUTHORIZED: 'Нет отдельного runtime допуска, актуального согласия или enrolled provenance.',
  RUNTIME_ACCESS_CHANGED: 'Сессия изменилась. Откройте панель заново.',
  INVALID_RUNTIME_INPUT: 'Пакет не соответствует ограниченному runtime контракту.',
  RUNTIME_REQUEST_FAILED: 'Запрос отклонён. Исторические данные не изменены.',
};

export type CurrentAction = () => boolean;

export function useRuntimeActions(sessionCurrent: () => boolean) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(false);
  const action = useRef(0);
  const view = useRef(0);
  const invalidatePending = useCallback(() => {
    action.current++;
    view.current++;
  }, []);

  const fail = useCallback((e: unknown) => {
    setError(
      errors[e instanceof Error ? e.message : ''] ?? 'Runtime-запрос не выполнен; live доступ не расширен.',
    );
  }, []);

  const beginSession = useCallback(() => {
    mounted.current = true;
    invalidatePending();
  }, [invalidatePending]);

  const endSession = useCallback(() => {
    mounted.current = false;
    invalidatePending();
  }, [invalidatePending]);

  const run = async (fn: (current: CurrentAction) => Promise<void>) => {
    if (!mounted.current || !sessionCurrent()) {
      return;
    }

    const token = ++action.current;
    const selection = view.current;
    const current = () =>
      mounted.current && sessionCurrent() && action.current === token && view.current === selection;
    setBusy(true);
    setError('');
    try {
      await fn(current);
    } catch (e) {
      if (current()) {
        fail(e);
      }
    } finally {
      if (current()) {
        setBusy(false);
      }
    }
  };

  return { busy, error, setBusy, setError, fail, beginSession, endSession, invalidatePending, view, run };
}
