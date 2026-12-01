import {
  buildRegisterSubmitPayload,
  buildResetPasswordSubmitPayload,
  buildVerifyRecoveryCodePayload,
} from '@/features/auth/model/modules/auth-form/auth-form-submit';

describe('auth-form-submit', () => {
  it('maps register form values to api payload', () => {
    expect(
      buildRegisterSubmitPayload({
        fullName: 'John Doe',
        email: 'john@example.com',
        password: 'Qwerty123!',
        confirmPassword: 'Qwerty123!',
        acceptTerms: true,
      }),
    ).toEqual({
      full_name: 'John Doe',
      email: 'john@example.com',
      password: 'Qwerty123!',
    });
  });

  it('returns verify-code payload only when email is present and submit is allowed', () => {
    expect(
      buildVerifyRecoveryCodePayload({
        email: 'john@example.com',
        code: '123456',
        canSubmitCode: true,
      }),
    ).toEqual({
      email: 'john@example.com',
      code: '123456',
    });

    expect(
      buildVerifyRecoveryCodePayload({
        email: '',
        code: '123456',
        canSubmitCode: true,
      }),
    ).toBeNull();

    expect(
      buildVerifyRecoveryCodePayload({
        email: 'john@example.com',
        code: '123456',
        canSubmitCode: false,
      }),
    ).toBeNull();
  });

  it('builds reset-password payload only when token and email are available', () => {
    expect(
      buildResetPasswordSubmitPayload({
        email: 'john@example.com',
        token: 'token-123',
        formValues: {
          newPassword: 'Qwerty123!',
          confirmPassword: 'Qwerty123!',
        },
      }),
    ).toEqual({
      token: 'token-123',
      email: 'john@example.com',
      new_password: 'Qwerty123!',
    });

    expect(
      buildResetPasswordSubmitPayload({
        email: '',
        token: 'token-123',
        formValues: {
          newPassword: 'Qwerty123!',
          confirmPassword: 'Qwerty123!',
        },
      }),
    ).toBeNull();

    expect(
      buildResetPasswordSubmitPayload({
        email: 'john@example.com',
        token: '',
        formValues: {
          newPassword: 'Qwerty123!',
          confirmPassword: 'Qwerty123!',
        },
      }),
    ).toBeNull();
  });
});
