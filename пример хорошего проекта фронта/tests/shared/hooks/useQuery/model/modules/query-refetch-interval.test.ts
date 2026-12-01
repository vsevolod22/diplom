import { scheduleQueryRefetch } from '@/shared/hooks/useQuery/model/modules/query-refetch-interval';

describe('scheduleQueryRefetch', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('returns undefined when refetch interval is disabled', () => {
    const onRefetch = jest.fn();

    const intervalId = scheduleQueryRefetch(undefined, onRefetch);

    expect(intervalId).toBeUndefined();
    expect(onRefetch).not.toHaveBeenCalled();
  });

  it('triggers callback once and clears interval internally', () => {
    const onRefetch = jest.fn();

    const intervalId = scheduleQueryRefetch(100, onRefetch);

    expect(intervalId).toBeDefined();

    jest.advanceTimersByTime(100);
    expect(onRefetch).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(300);
    expect(onRefetch).toHaveBeenCalledTimes(1);
  });
});
