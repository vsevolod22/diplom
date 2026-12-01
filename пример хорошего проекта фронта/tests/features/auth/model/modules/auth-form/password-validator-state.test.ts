import { shouldShowPasswordValidator } from '@/features/auth/model/modules/auth-form/password-validator-state';

describe('password-validator-state', () => {
  it('shows validator only when password field is focused and not empty', () => {
    expect(shouldShowPasswordValidator(true, 'Qwerty123!')).toBe(true);
    expect(shouldShowPasswordValidator(false, 'Qwerty123!')).toBe(false);
    expect(shouldShowPasswordValidator(true, '')).toBe(false);
    expect(shouldShowPasswordValidator(true, undefined)).toBe(false);
  });
});
