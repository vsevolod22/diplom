export type QueryRequestAction = 'init' | 'refetch';

interface QueryRequestActionStateSetters {
  setIsFetching: (value: boolean) => void;
  setIsLoading: (value: boolean) => void;
  setIsRefetching: (value: boolean) => void;
}

export const startQueryRequestAction = (
  action: QueryRequestAction,
  setters: QueryRequestActionStateSetters,
): void => {
  setters.setIsFetching(true);

  if (action === 'init') {
    setters.setIsLoading(true);
    return;
  }

  setters.setIsRefetching(true);
};

export const finishQueryRequestAction = (
  action: QueryRequestAction,
  setters: QueryRequestActionStateSetters,
): void => {
  setters.setIsFetching(false);

  if (action === 'init') {
    setters.setIsLoading(false);
    return;
  }

  setters.setIsRefetching(false);
};
