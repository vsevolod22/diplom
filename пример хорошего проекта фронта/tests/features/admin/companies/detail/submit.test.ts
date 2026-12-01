import {
  applyAdminCompanyParticipantEditServerErrors,
  applyAdminCompanyParticipantOnboardingServerErrors,
  buildAdminCompanyParticipantUpdatePayload,
} from '@/features/admin/companies/detail/submit';

describe('admin company participant submit helpers', () => {
  it('builds a selective participant patch payload from dirty fields', () => {
    expect(
      buildAdminCompanyParticipantUpdatePayload(
        {
          role: 'admin',
          spec: 'Operations lead',
          status: 'frozen',
        },
        {
          spec: true,
        },
        'member-1',
      ),
    ).toEqual({
      id: 'member-1',
      spec: 'Operations lead',
      status: 'frozen',
    });

    expect(
      buildAdminCompanyParticipantUpdatePayload(
        {
          role: 'user',
          spec: '',
          status: 'active',
        },
        {},
        'member-2',
      ),
    ).toBeNull();
  });

  it('maps onboarding server field errors back into RHF row paths', () => {
    const setError = jest.fn<void, [unknown, unknown]>();

    applyAdminCompanyParticipantOnboardingServerErrors({
      error: {
        detail: [
          {
            loc: ['body', 'invitations', 1, 'email'],
            msg: 'Email already invited',
            type: 'value_error',
          },
        ],
      },
      fallbackMessage: 'Fallback onboarding error',
      setError,
    });

    expect(setError).toHaveBeenCalledWith('invitations.1.email', {
      type: 'server',
      message: 'Email already invited',
    });
  });

  it('falls back to root.server when participant edit errors do not map to a field', () => {
    const setError = jest.fn<void, [unknown, unknown]>();

    applyAdminCompanyParticipantEditServerErrors({
      error: {
        detail: 'Unexpected update failure',
      },
      fallbackMessage: 'Fallback edit error',
      setError,
    });

    expect(setError).toHaveBeenCalledWith('root.server', {
      type: 'server',
      message: 'Unexpected update failure',
    });
  });
});
