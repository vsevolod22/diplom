type QueryClientMock = {
  invalidateQueries: jest.Mock<Promise<void>, [unknown]>;
  setQueryData: jest.Mock<void, [unknown, unknown]>;
};

type MutationLike = {
  error?: unknown;
  isError: boolean;
  isPending: boolean;
  mutateAsync: jest.Mock<Promise<{ data: { id: string; title?: string } }>, [unknown]>;
  reset: jest.Mock<void, []>;
};

const queryClientMock: QueryClientMock = {
  invalidateQueries: jest.fn<Promise<void>, [unknown]>().mockResolvedValue(),
  setQueryData: jest.fn<void, [unknown, unknown]>(),
};

const getApiV1CompanyCompanyIdQueryKeyMock = jest.fn((params: { company_id: string }) => [
  { url: '/api/v1/company/:company_id/', params },
]);
const getApiV1CompanyQueryKeyMock = jest.fn(() => [{ url: '/api/v1/company/' }]);
const usePostApiV1CompanyMock = jest.fn<MutationLike, [unknown]>();
const usePatchApiV1CompanyCompanyIdMock = jest.fn<MutationLike, [unknown]>();
const useDeleteApiV1CompanyCompanyIdMock = jest.fn<MutationLike, [unknown]>();

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => queryClientMock,
}));

jest.mock('@/shared/api/kubb-client-config', () => ({
  kubbAuthHookClientOptions: {
    client: {
      scope: 'auth-hook',
    },
  },
}));

jest.mock('@/shared/api/parse-api-error', () => ({
  parseApiError: (error: unknown) => error,
}));

jest.mock('@/shared/api/kubb', () => ({
  getApiV1CompanyCompanyIdQueryKey: (...args: unknown[]) => getApiV1CompanyCompanyIdQueryKeyMock(...args),
  getApiV1CompanyQueryKey: () => getApiV1CompanyQueryKeyMock(),
  useDeleteApiV1CompanyCompanyId: (...args: unknown[]) => useDeleteApiV1CompanyCompanyIdMock(...args),
  usePatchApiV1CompanyCompanyId: (...args: unknown[]) => usePatchApiV1CompanyCompanyIdMock(...args),
  usePostApiV1Company: (...args: unknown[]) => usePostApiV1CompanyMock(...args),
}));

import {
  useAdminCreateCompanyMutation,
  useAdminDeleteCompanyMutation,
  useAdminUpdateCompanyMutation,
} from '@/features/admin/companies/crud/mutations';

const createMutation = ({
  responseData,
  onSuccess,
}: {
  responseData: { id: string; title?: string };
  onSuccess?: (response: { data: { id: string; title?: string } }, variables: unknown) => Promise<void> | void;
}): MutationLike => ({
  isError: false,
  isPending: false,
  mutateAsync: jest.fn(async (variables) => {
    const response = { data: responseData };
    await onSuccess?.(response, variables);
    return response;
  }),
  reset: jest.fn(),
});

describe('admin company mutations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('patches detail cache and invalidates list cache after create', async () => {
    usePostApiV1CompanyMock.mockImplementation((options: { mutation?: { onSuccess?: MutationLike['mutateAsync'] } }) =>
      createMutation({
        responseData: {
          id: 'company-1',
          title: 'AutoBrief',
        },
        onSuccess: options.mutation?.onSuccess,
      }),
    );

    const mutation = useAdminCreateCompanyMutation();
    const company = await mutation.createCompanyAsync({
      id: null,
      title: 'AutoBrief',
      desc: 'Internal workspace',
      status: 'active',
    });

    expect(company).toEqual({
      id: 'company-1',
      title: 'AutoBrief',
    });
    expect(queryClientMock.setQueryData).toHaveBeenCalledWith(
      [{ url: '/api/v1/company/:company_id/', params: { company_id: 'company-1' } }],
      {
        data: {
          id: 'company-1',
          title: 'AutoBrief',
        },
      },
    );
    expect(queryClientMock.invalidateQueries).toHaveBeenCalledWith({
      queryKey: [{ url: '/api/v1/company/' }],
    });
  });

  it('reuses mutation echoes as the next edit baseline', async () => {
    usePatchApiV1CompanyCompanyIdMock.mockImplementation(
      (options: { mutation?: { onSuccess?: MutationLike['mutateAsync'] } }) =>
        createMutation({
          responseData: {
            id: 'company-2',
            title: 'Updated company',
          },
          onSuccess: options.mutation?.onSuccess,
        }),
    );

    const mutation = useAdminUpdateCompanyMutation();
    const company = await mutation.updateCompanyAsync('company-2', {
      title: 'Updated company',
    });

    expect(company).toEqual({
      id: 'company-2',
      title: 'Updated company',
    });
    expect(queryClientMock.setQueryData).toHaveBeenCalledWith(
      [{ url: '/api/v1/company/:company_id/', params: { company_id: 'company-2' } }],
      {
        data: {
          id: 'company-2',
          title: 'Updated company',
        },
      },
    );
    expect(queryClientMock.invalidateQueries).toHaveBeenCalledWith({
      queryKey: [{ url: '/api/v1/company/' }],
    });
  });

  it('centralizes delete flow cache updates in one boundary', async () => {
    useDeleteApiV1CompanyCompanyIdMock.mockImplementation(
      (options: { mutation?: { onSuccess?: MutationLike['mutateAsync'] } }) =>
        createMutation({
          responseData: {
            id: 'company-3',
            title: 'Deleted company',
          },
          onSuccess: options.mutation?.onSuccess,
        }),
    );

    const mutation = useAdminDeleteCompanyMutation();
    const company = await mutation.deleteCompanyAsync('company-3');

    expect(company).toEqual({
      id: 'company-3',
      title: 'Deleted company',
    });
    expect(queryClientMock.setQueryData).toHaveBeenCalledWith(
      [{ url: '/api/v1/company/:company_id/', params: { company_id: 'company-3' } }],
      {
        data: {
          id: 'company-3',
          title: 'Deleted company',
        },
      },
    );
    expect(queryClientMock.invalidateQueries).toHaveBeenCalledWith({
      queryKey: [{ url: '/api/v1/company/' }],
    });
  });
});
