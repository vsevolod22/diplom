const useQueryMock = jest.fn();
const getApiV1ProjectUserProjectIdQueryOptionsMock = jest.fn();
const generatedQueryFnMock = jest.fn();
const formatErrorMessageMock = jest.fn();
const parseApiErrorMock = jest.fn();

const kubbAuthRequestClientMock = { id: 'kubb-auth-client' };

jest.mock('@tanstack/react-query', () => ({
  useQuery: (config: unknown) => useQueryMock(config),
}));

jest.mock('@/shared/api/kubb', () => ({
  getApiV1ProjectUserProjectIdQueryKey: (
    { project_id }: { project_id: string },
    params: { q?: string },
  ) => [{ url: '/api/v1/project-user/:project_id/', params: { project_id } }, params],
  getApiV1ProjectUserProjectIdQueryOptions: (...args: unknown[]) =>
    getApiV1ProjectUserProjectIdQueryOptionsMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: kubbAuthRequestClientMock,
}));

jest.mock('@/features/projects/model/api/format-project-error', () => ({
  formatErrorMessage: (...args: unknown[]) => formatErrorMessageMock(...args),
}));

jest.mock('@/shared/api/parse-api-error', () => ({
  parseApiError: (...args: unknown[]) => parseApiErrorMock(...args),
}));

import type { ProjectMemberDTO } from '@/features/projects/model/types';
import { useProjectUsers } from '@/features/projects/model/api/use-project-users';
import { projectQueryKeys } from '@/features/projects/model/api/project-query-keys';

type QueryLike = {
  data?: unknown;
  error?: unknown;
  isLoading: boolean;
  isSuccess: boolean;
  isError: boolean;
  refetch: jest.Mock;
};

type UseQueryConfig = {
  queryKey: readonly unknown[];
  queryFn: () => Promise<unknown>;
  enabled?: boolean;
};

const createQueryResult = (overrides: Partial<QueryLike> = {}): QueryLike => ({
  data: undefined,
  error: undefined,
  isLoading: false,
  isSuccess: false,
  isError: false,
  refetch: jest.fn(),
  ...overrides,
});

const getQueryConfig = (): UseQueryConfig => useQueryMock.mock.calls[0][0] as UseQueryConfig;

describe('TASK-026 useProjectUsers typed contract', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useQueryMock.mockReturnValue(createQueryResult());
    getApiV1ProjectUserProjectIdQueryOptionsMock.mockReturnValue({
      queryFn: generatedQueryFnMock,
    });
    formatErrorMessageMock.mockReturnValue(undefined);
    parseApiErrorMock.mockReturnValue({});
  });

  it('returns typed users array for project access and role editing consumers', () => {
    const responseUsers: ProjectMemberDTO[] = [
      {
        id: 'member-1',
        user_id: 'user-1',
        role: 'admin',
        is_creator: false,
        full_name: 'Alice Doe',
      },
    ];
    useQueryMock.mockReturnValue(
      createQueryResult({
        data: responseUsers,
      }),
    );

    const result = useProjectUsers('project-77');

    const typedUsers: ProjectMemberDTO[] = result.users;
    expect(Array.isArray(typedUsers)).toBe(true);
    expect(typedUsers).toEqual(responseUsers);
    expect(typedUsers[0]?.role).toBe('admin');
  });

  it('normalizes malformed payload to empty users array', () => {
    useQueryMock.mockReturnValue(
      createQueryResult({
        data: { unexpected: true },
      }),
    );

    const result = useProjectUsers('project-77');

    expect(result.users).toEqual([]);
  });

  it('keeps users query key contract and calls kubb project users endpoint', async () => {
    generatedQueryFnMock.mockResolvedValue({
      data: [{ user_id: 'user-1' }],
    });

    useProjectUsers('project-3', 'john', true);
    const queryConfig = getQueryConfig();

    expect(queryConfig.enabled).toBe(true);
    expect(queryConfig.queryKey).toEqual(projectQueryKeys.users('project-3', 'john'));

    await queryConfig.queryFn();
    expect(getApiV1ProjectUserProjectIdQueryOptionsMock).toHaveBeenCalledWith(
      {
        project_id: 'project-3',
        params: {
          q: 'john',
        },
      },
      {
        client: kubbAuthRequestClientMock,
      },
    );
    expect(generatedQueryFnMock).toHaveBeenCalled();
  });
});
