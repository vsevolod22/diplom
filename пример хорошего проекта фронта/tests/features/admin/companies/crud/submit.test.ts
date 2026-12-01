const setFormRootServerErrorMock = jest.fn<void, [unknown]>();

jest.mock('@/shared/api/parse-api-error', () => ({
  parseApiError: (error: unknown) => error,
}));

jest.mock('@/shared/utils', () => ({
  setFormRootServerError: (...args: unknown[]) => setFormRootServerErrorMock(...args),
}));

import {
  applyAdminCompanyServerErrors,
  buildAdminCompanyCreatePayload,
  buildAdminCompanyUpdatePayload,
} from '@/features/admin/companies/crud/submit';

describe('admin company submit helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('keeps create payload aligned with canonical company contract', () => {
    expect(
      buildAdminCompanyCreatePayload({
        title: 'AutoBrief',
        desc: 'Internal workspace',
        status: 'active',
      }),
    ).toEqual({
      id: null,
      title: 'AutoBrief',
      desc: 'Internal workspace',
      status: 'active',
    });
  });

  it('builds patch payload only from dirty fields', () => {
    expect(
      buildAdminCompanyUpdatePayload(
        {
          title: 'Updated title',
          desc: 'Updated description',
          status: 'frozen',
        },
        {
          title: true,
          status: true,
        },
      ),
    ).toEqual({
      title: 'Updated title',
      status: 'frozen',
    });

    expect(
      buildAdminCompanyUpdatePayload(
        {
          title: 'Updated title',
          desc: 'Updated description',
          status: 'frozen',
        },
        {},
      ),
    ).toBeNull();
  });

  it('maps API validation issues back into RHF field errors', () => {
    const setError = jest.fn<void, [string, { type: string; message: string }]>();

    applyAdminCompanyServerErrors({
      error: {
        detail: [
          {
            loc: ['body', 'title'],
            msg: 'Title already exists',
          },
          {
            loc: ['body', 'status'],
            msg: 'Invalid status',
          },
        ],
        message: 'Validation failed',
      },
      fallbackMessage: 'Fallback message',
      setError,
    });

    expect(setError).toHaveBeenNthCalledWith(1, 'title', {
      type: 'server',
      message: 'Title already exists',
    });
    expect(setError).toHaveBeenNthCalledWith(2, 'status', {
      type: 'server',
      message: 'Invalid status',
    });
    expect(setFormRootServerErrorMock).not.toHaveBeenCalled();
  });

  it('falls back to root form error when API issues cannot map to fields', () => {
    const setError = jest.fn<void, [string, { type: string; message: string }]>();

    applyAdminCompanyServerErrors({
      error: {
        detail: 'Unexpected failure',
        message: 'Unexpected failure',
      },
      fallbackMessage: 'Fallback message',
      setError,
    });

    expect(setError).not.toHaveBeenCalled();
    expect(setFormRootServerErrorMock).toHaveBeenCalledWith({
      setError,
      message: 'Unexpected failure',
    });
  });
});
