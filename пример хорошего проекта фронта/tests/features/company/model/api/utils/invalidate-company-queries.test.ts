const invalidateQueriesMock = jest.fn(async () => undefined);

jest.mock('@/shared/api/query-client', () => ({
  queryClient: {
    invalidateQueries: (...args: unknown[]) => invalidateQueriesMock(...args),
  },
}));

jest.mock('@/shared/api/kubb', () => ({
  getApiV1CompanyQueryKey: () => [{ url: '/api/v1/company/' }],
  getApiV1CompanyCompanyIdQueryKey: ({ company_id }: { company_id: string }) => [
    { url: '/api/v1/company/:company_id/', params: { company_id } },
  ],
  getApiV1CompanyUserCompanyIdQueryKey: (
    { company_id }: { company_id: string },
    params: { status: string },
  ) => [{ url: '/api/v1/company-user/:company_id/', params: { company_id } }, params],
}));

import { invalidateCompanyQueries } from '@/features/company/model/api/utils/invalidate-company-queries';

describe('invalidateCompanyQueries', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('invalidates list, detail and users keys for company scope', async () => {
    await invalidateCompanyQueries('company-1');

    const callArg = invalidateQueriesMock.mock.calls[0][0] as {
      predicate: (query: { queryKey: unknown[] }) => boolean;
    };
    const predicate = callArg.predicate;

    expect(predicate({ queryKey: ['get', '/api/v1/company/'] })).toBe(true);
    expect(
      predicate({
        queryKey: ['get', '/api/v1/company/{company_id}/', { params: { path: { company_id: 'company-1' } } }],
      }),
    ).toBe(true);
    expect(
      predicate({
        queryKey: ['get', '/api/v1/company-user/{company_id}/', { params: { path: { company_id: 'company-1' } } }],
      }),
    ).toBe(true);

    expect(
      predicate({
        queryKey: ['get', '/api/v1/company/{company_id}/', { params: { path: { company_id: 'company-2' } } }],
      }),
    ).toBe(false);
    expect(
      predicate({
        queryKey: ['get', '/api/v1/company-user/{company_id}/', { params: { path: { company_id: 'company-2' } } }],
      }),
    ).toBe(false);
  });
});
