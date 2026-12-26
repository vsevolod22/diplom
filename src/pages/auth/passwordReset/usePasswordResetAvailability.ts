import { usePasswordResetReadiness } from '@/features/auth/model/usePasswordResetReadiness';

export function usePasswordResetAvailability(showAvailability: boolean, busy: boolean) {
  const readiness = usePasswordResetReadiness({ active: showAvailability, busy });
  const checkingAvailability = showAvailability && (readiness.isPending || readiness.isFetching);
  const ready = readiness.isSuccess && !readiness.isFetching && readiness.data.available;
  // Availability is a status with a manual check action, never a false send error before submission.
  let availabilityIssue: string | null = null;

  if (showAvailability && !checkingAvailability) {
    if (readiness.isError) {
      availabilityIssue = 'Не удалось проверить доступность восстановления.';
    } else if (readiness.data?.available === false) {
      availabilityIssue =
        readiness.data.reason === 'AUTH_UNAVAILABLE'
          ? 'Сервис аккаунтов временно недоступен.'
          : 'Отправка писем для восстановления недоступна.';
    }
  }

  const showAvailabilityBlock = showAvailability && Boolean(checkingAvailability || availabilityIssue);

  function recheck() {
    return readiness.refetch({ cancelRefetch: false });
  }

  return { ready, recheck, availabilityIssue, showAvailabilityBlock, checkingAvailability };
}
