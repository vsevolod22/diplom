const useQueryMock = jest.fn();
const getApiV1CompanyUserCompanyIdQueryOptionsMock = jest.fn();
const generatedQueryFnMock = jest.fn();
const parseApiErrorMock = jest.fn();
const formatCompanyErrorMessageMock = jest.fn();

const kubbAuthRequestClientMock = { id: 'kubb-auth-client' };

jest.mock('@tanstack/react-query', () => ({
  useQuery: (config: unknown) => useQueryMock(config),
}));

jest.mock('@/shared/api/kubb', () => ({
  getApiV1CompanyUserCompanyIdQueryKey: (
    { company_id }: { company_id: string },
    params: { status: string },
  ) => [{ url: '/api/v1/company-user/:company_id/', params: { company_id } }, params],
  getApiV1CompanyUserCompanyIdQueryOptions: (...args: unknown[]) =>
    getApiV1CompanyUserCompanyIdQueryOptionsMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: kubbAuthRequestClientMock,
}));

jest.mock('@/shared/api/parse-api-error', () => ({
  parseApiError: (...args: unknown[]) => parseApiErrorMock(...args),
}));

jest.mock('@/features/company/model/api/format-company-error', () => ({
  formatCompanyErrorMessage: (...args: unknown[]) => formatCompanyErrorMessageMock(...args),
}));

import { useListCompanyUsers } from '@/features/company/model/api/use-list-company-users';
import type { GetApiV1CompanyUserCompanyIdQueryResponse } from '@/shared/api/kubb/types';

type QueryResultLike = {
  data?: unknown;
  error?: unknown;
  isLoading: boolean;
  isSuccess: boolean;
  isError: boolean;
  refetch: jest.Mock;
};

type QueryConfig = {
  queryKey: unknown[];
  queryFn: () => Promise<unknown>;
  enabled?: boolean;
};

const createQueryResult = (overrides: Partial<QueryResultLike> = {}): QueryResultLike => ({
  data: undefined,
  error: undefined,
  isLoading: false,
  isSuccess: false,
  isError: false,
  refetch: jest.fn(),
  ...overrides,
});

const createUsersResponse = (): GetApiV1CompanyUserCompanyIdQueryResponse => [
  {
    id: 'user-row-1',
    company_id: 'company-1',
    user_id: 'user-1',
    creator_id: 'creator-1',
    created_at: null,
    updated_at: null,
    role: 'admin',
  },
];

const getQueryConfig = (): QueryConfig => useQueryMock.mock.calls[0][0] as QueryConfig;

describe('TASK-025/TASK-054 useListCompanyUsers behavior after kubb migration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useQueryMock.mockReturnValue(createQueryResult());
    getApiV1CompanyUserCompanyIdQueryOptionsMock.mockReturnValue({
      queryFn: generatedQueryFnMock,
    });
    parseApiErrorMock.mockReturnValue({});
    formatCompanyErrorMessageMock.mockReturnValue(undefined);
  });

  it('passes typed path/query params and returns users response as-is', () => {
    const usersResponse = createUsersResponse();
    useQueryMock.mockReturnValue(
      createQueryResult({
        data: usersResponse,
        isSuccess: true,
      }),
    );

    const result = useListCompanyUsers('company-1', 'active');

    expect(getQueryConfig().queryKey).toEqual([
      { url: '/api/v1/company-user/:company_id/', params: { company_id: 'company-1' } },
      { status: 'active' },
    ]);
    expect(getQueryConfig().enabled).toBe(true);
    expect(getQueryConfig()).toEqual(
      expect.objectContaining({
        queryFn: expect.any(Function),
      }),
    );
    expect(result.users).toEqual(usersResponse);
    expect(result.isSuccess).toBe(true);
  });

  it('keeps status filter contract for frozen requests', () => {
    useListCompanyUsers('company-1', 'frozen');

    expect(getQueryConfig().queryKey).toEqual([
      { url: '/api/v1/company-user/:company_id/', params: { company_id: 'company-1' } },
      { status: 'frozen' },
    ]);
  });

  it('returns empty users and disabled flags when companyId is missing', () => {
    useQueryMock.mockReturnValue(
      createQueryResult({
        data: createUsersResponse(),
        isLoading: true,
        isSuccess: true,
      }),
    );

    const result = useListCompanyUsers(null, 'active');

    expect(getQueryConfig().enabled).toBe(false);
    expect(result.users).toEqual([]);
    expect(result.isLoading).toBe(false);
    expect(result.isSuccess).toBe(false);
    expect(result.isError).toBe(false);
  });

  it('formats error message from parsed API error detail', () => {
    const rawError = { response: { status: 422 }, detail: 'Validation failed' };
    useQueryMock.mockReturnValue(
      createQueryResult({
        error: rawError,
        isError: true,
      }),
    );
    parseApiErrorMock.mockReturnValue({
      detail: 'Validation failed',
    });
    formatCompanyErrorMessageMock.mockReturnValue('formatted:Validation failed');

    const result = useListCompanyUsers('company-1', 'active');

    expect(parseApiErrorMock).toHaveBeenCalledWith(rawError);
    expect(formatCompanyErrorMessageMock).toHaveBeenCalledWith('Validation failed');
    expect(result.errorMessage).toBe('formatted:Validation failed');
  });

  it('uses generated query options with auth client and unwraps users response', async () => {
    generatedQueryFnMock.mockResolvedValue({
      data: createUsersResponse(),
    });

    useListCompanyUsers('company-5', 'active');
    await getQueryConfig().queryFn();

    expect(getApiV1CompanyUserCompanyIdQueryOptionsMock).toHaveBeenCalledWith(
      {
        company_id: 'company-5',
        params: {
          status: 'active',
        },
      },
      {
        client: kubbAuthRequestClientMock,
      },
    );
    expect(generatedQueryFnMock).toHaveBeenCalled();
  });
});
