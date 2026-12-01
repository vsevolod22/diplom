export const RECOVERY_CODE_LENGTH = 6;
export const RECOVERY_CODE_RESEND_TIMEOUT_SECONDS = 60;
export const RECOVERY_CODE_SLOT_INDEXES = Array.from(
  { length: RECOVERY_CODE_LENGTH },
  (_, index) => index,
);

export const getNextRecoveryCountdownValue = (previous: number): number =>
  previous <= 1 ? 0 : previous - 1;

export const formatRecoveryCountdown = (timeLeft: number): string => {
  const minutes = Math.floor(timeLeft / 60)
    .toString()
    .padStart(2, '0');
  const seconds = (timeLeft % 60).toString().padStart(2, '0');

  return `${minutes}:${seconds}`;
};
