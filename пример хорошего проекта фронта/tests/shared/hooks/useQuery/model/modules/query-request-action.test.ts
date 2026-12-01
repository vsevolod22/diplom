import {
  finishQueryRequestAction,
  startQueryRequestAction,
} from '@/shared/hooks/useQuery/model/modules/query-request-action';

interface QueryActionState {
  isFetching: boolean;
  isLoading: boolean;
  isRefetching: boolean;
}

const createStateSetters = (state: QueryActionState) => ({
  setIsFetching: (value: boolean) => {
    state.isFetching = value;
  },
  setIsLoading: (value: boolean) => {
    state.isLoading = value;
  },
  setIsRefetching: (value: boolean) => {
    state.isRefetching = value;
  },
});

describe('query request action state', () => {
  it('handles start transition for init action', () => {
    const state: QueryActionState = {
      isFetching: false,
      isLoading: false,
      isRefetching: false,
    };

    startQueryRequestAction('init', createStateSetters(state));

    expect(state).toEqual({
      isFetching: true,
      isLoading: true,
      isRefetching: false,
    });
  });

  it('handles start transition for refetch action', () => {
    const state: QueryActionState = {
      isFetching: false,
      isLoading: false,
      isRefetching: false,
    };

    startQueryRequestAction('refetch', createStateSetters(state));

    expect(state).toEqual({
      isFetching: true,
      isLoading: false,
      isRefetching: true,
    });
  });

  it('handles finish transition for init action without mutating refetch flag', () => {
    const state: QueryActionState = {
      isFetching: true,
      isLoading: true,
      isRefetching: true,
    };

    finishQueryRequestAction('init', createStateSetters(state));

    expect(state).toEqual({
      isFetching: false,
      isLoading: false,
      isRefetching: true,
    });
  });

  it('handles finish transition for refetch action without mutating loading flag', () => {
    const state: QueryActionState = {
      isFetching: true,
      isLoading: true,
      isRefetching: true,
    };

    finishQueryRequestAction('refetch', createStateSetters(state));

    expect(state).toEqual({
      isFetching: false,
      isLoading: true,
      isRefetching: false,
    });
  });
});
