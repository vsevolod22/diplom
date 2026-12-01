export const scheduleQueryRefetch = (
  refetchInterval: number | undefined,
  onRefetch: () => void,
): ReturnType<typeof setInterval> | undefined => {
  if (!refetchInterval) {
    return undefined;
  }

  const interval = setInterval(() => {
    clearInterval(interval);
    onRefetch();
  }, refetchInterval);

  return interval;
};
