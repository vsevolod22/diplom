const useQueryMock = jest.fn();
const getApiV1CompanyCompanyIdQueryOptionsMock = jest.fn();
const generatedQueryFnMock = jest.fn();
const mapCompanyDtoToCompanyMock = jest.fn();
const i18nTranslateMock = jest.fn();

const kubbAuthRequestClientMock = { id: 'kubb-auth-client' };

jest.mock('react', () => ({
  useMemo: <T>(factory: () => T): T => factory(),
}));

jest.mock('@tanstack/react-query', () => ({
  useQuery: (config: unknown) => useQueryMock(config),
}));

jest.mock('@/shared/api/kubb', () => ({
  getApiV1CompanyCompanyIdQueryKey: ({ company_id }: { company_id: string }) => [
    { url: '/api/v1/company/:company_id/', params: { company_id } },
  ],
  getApiV1CompanyCompanyIdQueryOptions: (...args: unknown[]) => getApiV1CompanyCompanyIdQueryOptionsMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: kubbAuthRequestClientMock,
}));

jest.mock('@/features/company/model/mappers/company-member.mappers', () => ({
  mapCompanyDtoToCompany: (...args: unknown[]) => mapCompanyDtoToCompanyMock(...args),
}));

jest.mock('@/shared/config/i18n/i18n', () => ({
  __esModule: true,
  default: {
    t: (...args: unknown[]) => i18nTranslateMock(...args),
  },
}));

import { useCompanyDetails } from '@/features/company/model/api/use-company-details';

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

const getQueryConfig = (): QueryConfig => useQueryMock.mock.calls[0][0] as QueryConfig;

describe('useCompanyDetails', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useQueryMock.mockReturnValue(createQueryResult());
    getApiV1CompanyCompanyIdQueryOptionsMock.mockReturnValue({
      queryFn: generatedQueryFnMock,
    });
    i18nTranslateMock.mockReturnValue('Не удалось загрузить данные компании.');
    mapCompanyDtoToCompanyMock.mockReturnValue({
      id: 'mapped-company-id',
    });
  });

  it('keeps disabled behavior when companyId is missing', () => {
    const result = useCompanyDetails();

    expect(getQueryConfig().enabled).toBe(false);
    expect(getQueryConfig().queryKey).toEqual([{ url: '/api/v1/company/:company_id/', params: { company_id: '' } }]);
    expect(result.company).toBeNull();
  });

  it('maps API company DTO to domain model', () => {
    useQueryMock.mockReturnValue(
      createQueryResult({
        data: {
          id: 'company-1',
        },
      }),
    );

    const result = useCompanyDetails('company-1');

    expect(mapCompanyDtoToCompanyMock).toHaveBeenCalledWith({
      id: 'company-1',
    });
    expect(result.company).toEqual({
      id: 'mapped-company-id',
    });
  });

  it('uses generated query options with auth client and unwraps response data', async () => {
    generatedQueryFnMock.mockResolvedValue({
      data: { id: 'company-5' },
    });

    useCompanyDetails('company-5');
    await getQueryConfig().queryFn();

    expect(getApiV1CompanyCompanyIdQueryOptionsMock).toHaveBeenCalledWith(
      {
        company_id: 'company-5',
      },
      {
        client: kubbAuthRequestClientMock,
      },
    );
    expect(generatedQueryFnMock).toHaveBeenCalled();
  });

  it('returns translated error message on query error', () => {
    useQueryMock.mockReturnValue(
      createQueryResult({
        isError: true,
      }),
    );

    const result = useCompanyDetails('company-7');

    expect(i18nTranslateMock).toHaveBeenCalledWith('company:errors.company_load_failed', {
      defaultValue: 'Не удалось загрузить данные компании.',
    });
    expect(result.errorMessage).toBe('Не удалось загрузить данные компании.');
  });
});
