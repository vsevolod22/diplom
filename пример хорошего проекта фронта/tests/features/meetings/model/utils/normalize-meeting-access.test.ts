import { normalizeMeetingAccess } from '@/features/meetings/core/normalize-meeting-access';

describe('TASK-039 normalizeMeetingAccess', () => {
  it('reads snake_case role and company id', () => {
    expect(
      normalizeMeetingAccess({
        role: ' admin ',
        company_id: ' company-1 ',
      }),
    ).toEqual({
      role: 'admin',
      companyId: 'company-1',
    });
  });

  it('uses fallback keys and converts finite numbers', () => {
    expect(
      normalizeMeetingAccess({
        role_name: 'owner',
        companyId: 42,
      }),
    ).toEqual({
      role: 'owner',
      companyId: '42',
    });
  });

  it('returns null fields for unsupported payload', () => {
    expect(normalizeMeetingAccess(null)).toEqual({
      role: null,
      companyId: null,
    });

    expect(
      normalizeMeetingAccess({
        role: ' ',
        company_id: '',
      }),
    ).toEqual({
      role: null,
      companyId: null,
    });
  });
});
