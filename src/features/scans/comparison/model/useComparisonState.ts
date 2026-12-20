import { createContext, useContext, useLayoutEffect, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';

export const ComparisonVisit = createContext<readonly unknown[] | null>(null);
type Choices = Record<string, unknown>;

// Keep only UI choices. The report rows always come from the newly authorized comparison.
export function useComparisonState<T>(field: string, initial: T) {
  const visit = useContext(ComparisonVisit);
  const client = useContext(QueryClientContext);
  const [value, setValue] = useState<T>(() => {
    const choices = visit && client?.getQueryData<Choices>(visit);

    return choices && Object.hasOwn(choices, field) ? (choices[field] as T) : initial;
  });
  useLayoutEffect(() => {
    if (!visit || !client?.getQueryState(visit)) {
      return;
    }

    const choices = client.getQueryData<Choices>(visit);

    if (value === (choices?.[field] ?? initial)) {
      return;
    }

    client.setQueryData(visit, { ...choices, [field]: value });
  }, [client, visit, field, initial, value]);

  return [value, setValue] as const;
}
