import { describe, expect, test } from '@jest/globals';
import {
  RECOVERY_CODE_LENGTH,
  RECOVERY_CODE_RESEND_TIMEOUT_SECONDS,
  RECOVERY_CODE_SLOT_INDEXES,
  canVerifyRecoveryCode,
  formatRecoveryCountdown,
  getNextRecoveryCountdownValue,
} from '@/features/auth/modules/reset-password/model/verification-code';

describe('verification-code model helpers (TASK-070)', () => {
  test('defines stable otp slots and defaults for verify-code flow', () => {
    expect(RECOVERY_CODE_LENGTH).toBe(6);
    expect(RECOVERY_CODE_RESEND_TIMEOUT_SECONDS).toBe(60);
    expect(RECOVERY_CODE_SLOT_INDEXES).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test('allows verify action only for complete code and known email', () => {
    expect(canVerifyRecoveryCode('123456', 'user@example.com')).toBe(true);
    expect(canVerifyRecoveryCode('12345', 'user@example.com')).toBe(false);
    expect(canVerifyRecoveryCode('123456', undefined)).toBe(false);
  });

  test('formats countdown and computes next timer value for resend flow', () => {
    expect(formatRecoveryCountdown(60)).toBe('01:00');
    expect(formatRecoveryCountdown(59)).toBe('00:59');
    expect(formatRecoveryCountdown(0)).toBe('00:00');

    expect(getNextRecoveryCountdownValue(60)).toBe(59);
    expect(getNextRecoveryCountdownValue(1)).toBe(0);
    expect(getNextRecoveryCountdownValue(0)).toBe(0);
  });
});
