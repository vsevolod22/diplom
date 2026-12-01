const useQueryMock = jest.fn();
const useMutationMock = jest.fn();
const invalidateQueriesMock = jest.fn();
const formatErrorMessageMock = jest.fn();
const parseApiErrorMock = jest.fn();
const toastErrorMock = jest.fn();

const getApiV1ProjectQueryOptionsMock = jest.fn();
const getApiV1ProjectProjectIdQueryOptionsMock = jest.fn();
const getApiV1ProjectUserProjectIdQueryOptionsMock = jest.fn();
const generatedListProjectsQueryFnMock = jest.fn();
const generatedGetProjectQueryFnMock = jest.fn();
const generatedProjectUsersQueryFnMock = jest.fn();
const usePostApiV1ProjectMock = jest.fn();
const usePatchApiV1ProjectProjectIdMock = jest.fn();
const useDeleteApiV1ProjectProjectIdMock = jest.fn();
const usePostApiV1ProjectUserProjectIdAddUsersMock = jest.fn();
const useDeleteApiV1ProjectUserProjectIdUserIdMock = jest.fn();
const usePatchApiV1ProjectUserProjectIdUserIdRoleMock = jest.fn();

const kubbAuthRequestClientMock = { id: 'kubb-auth-client' };

jest.mock('@tanstack/react-query', () => ({
  useQuery: (config: unknown) => useQueryMock(config),
  useMutation: (config: unknown) => useMutationMock(config),
  useQueryClient: () => ({
    invalidateQueries: (...args: unknown[]) => invalidateQueriesMock(...args),
  }),
}));

jest.mock('@/shared/api/kubb', () => ({
  getApiV1ProjectQueryKey: (params?: Record<string, unknown>) => [{ url: '/api/v1/project/' }, ...(params ? [params] : [])],
  getApiV1ProjectQueryOptions: (...args: unknown[]) => getApiV1ProjectQueryOptionsMock(...args),
  getApiV1ProjectProjectIdQueryKey: ({ project_id }: { project_id: string }) => [
    { url: '/api/v1/project/:project_id/', params: { project_id } },
  ],
  getApiV1ProjectProjectIdQueryOptions: (...args: unknown[]) => getApiV1ProjectProjectIdQueryOptionsMock(...args),
  getApiV1ProjectUserProjectIdQueryKey: (
    { project_id }: { project_id: string },
    params: { q?: string },
  ) => [{ url: '/api/v1/project-user/:project_id/', params: { project_id } }, params],
  getApiV1ProjectUserProjectIdQueryOptions: (...args: unknown[]) =>
    getApiV1ProjectUserProjectIdQueryOptionsMock(...args),
  usePostApiV1Project: (...args: unknown[]) => usePostApiV1ProjectMock(...args),
  usePatchApiV1ProjectProjectId: (...args: unknown[]) => usePatchApiV1ProjectProjectIdMock(...args),
  useDeleteApiV1ProjectProjectId: (...args: unknown[]) => useDeleteApiV1ProjectProjectIdMock(...args),
  usePostApiV1ProjectUserProjectIdAddUsers: (...args: unknown[]) => usePostApiV1ProjectUserProjectIdAddUsersMock(...args),
  useDeleteApiV1ProjectUserProjectIdUserId: (...args: unknown[]) => useDeleteApiV1ProjectUserProjectIdUserIdMock(...args),
  usePatchApiV1ProjectUserProjectIdUserIdRole: (...args: unknown[]) =>
    usePatchApiV1ProjectUserProjectIdUserIdRoleMock(...args),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: kubbAuthRequestClientMock,
}));

jest.mock('@/features/meetings', () => ({
  isMeetingListQueryKey: (queryKey: unknown[]) =>
    Array.isArray(queryKey) &&
    (queryKey[0] === 'meetings' ||
      (queryKey[0] as { url?: string } | undefined)?.url === '/api/v1/meeting/'),
  isMeetingDetailQueryKey: (queryKey: unknown[]) =>
    Array.isArray(queryKey) &&
    (queryKey[0] as { url?: string } | undefined)?.url === '/api/v1/meeting/{meeting_id}/',
}));

jest.mock('@/features/projects/model/api/format-project-error', () => ({
  formatErrorMessage: (...args: unknown[]) => formatErrorMessageMock(...args),
}));

jest.mock('@/shared/api/parse-api-error', () => ({
  parseApiError: (...args: unknown[]) => parseApiErrorMock(...args),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock('sonner', () => ({
  toast: {
    error: (...args: unknown[]) => toastErrorMock(...args),
  },
}));

import { useAddProjectUsers } from '@/features/projects/model/api/use-add-project-users';
import { useCreateProject } from '@/features/projects/model/api/use-create-project';
import { useDeleteProject } from '@/features/projects/model/api/use-delete-project';
import { useDeleteProjectUser } from '@/features/projects/model/api/use-delete-project-user';
import { useGetProject } from '@/features/projects/model/api/use-get-project';
import { useListProjects } from '@/features/projects/model/api/use-list-projects';
import { useProjectUsers } from '@/features/projects/model/api/use-project-users';
import { useUpdateProject } from '@/features/projects/model/api/use-update-project';
import { useUpdateProjectUserRole } from '@/features/projects/model/api/use-update-project-user-role';
import { createGetQueryKey } from '@/shared/api/query-key-utils';

type QueryLike = {
  data?: unknown;
  error?: unknown;
  isLoading: boolean;
  isSuccess: boolean;
  isError: boolean;
  refetch: jest.Mock;
};

type MutationLike = {
  mutate: jest.Mock<void, [unknown, unknown?]>;
  mutateAsync: jest.Mock<Promise<unknown>, [unknown]>;
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  error?: unknown;
  data?: unknown;
  reset: jest.Mock<void, []>;
};

type UseQueryConfig = {
  queryKey: unknown[];
  queryFn: () => Promise<unknown>;
  enabled?: boolean;
};

type UseMutationConfig = {
  onSuccess?: (data: unknown, variables: unknown) => Promise<void> | void;
};

type GeneratedMutationOptions = {
  client: {
    client: unknown;
  };
  mutation: UseMutationConfig & {
    onError?: (error: unknown) => void;
  };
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

const createMutation = (overrides: Partial<MutationLike> = {}): MutationLike => ({
  mutate: jest.fn(),
  mutateAsync: jest.fn(async () => ({})),
  isPending: false,
  isSuccess: false,
  isError: false,
  error: undefined,
  data: undefined,
  reset: jest.fn(),
  ...overrides,
});

const getQueryConfig = (): UseQueryConfig => useQueryMock.mock.calls[0][0] as UseQueryConfig;

describe('TASK-054 project hooks migration to kubb', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useQueryMock.mockReturnValue(createQueryResult());
    getApiV1ProjectQueryOptionsMock.mockReturnValue({
      queryFn: generatedListProjectsQueryFnMock,
    });
    getApiV1ProjectProjectIdQueryOptionsMock.mockReturnValue({
      queryFn: generatedGetProjectQueryFnMock,
    });
    getApiV1ProjectUserProjectIdQueryOptionsMock.mockReturnValue({
      queryFn: generatedProjectUsersQueryFnMock,
    });
    formatErrorMessageMock.mockReturnValue(undefined);
    parseApiErrorMock.mockReturnValue({});
    usePostApiV1ProjectMock.mockReturnValue(createMutation());
    usePatchApiV1ProjectProjectIdMock.mockReturnValue(createMutation());
    useDeleteApiV1ProjectProjectIdMock.mockReturnValue(createMutation());
    usePostApiV1ProjectUserProjectIdAddUsersMock.mockReturnValue(createMutation());
    useDeleteApiV1ProjectUserProjectIdUserIdMock.mockReturnValue(createMutation());
    usePatchApiV1ProjectUserProjectIdUserIdRoleMock.mockReturnValue(createMutation());
  });

  it('useListProjects keeps stable query key and uses generated query options with auth client', async () => {
    generatedListProjectsQueryFnMock.mockResolvedValue({
      data: [{ id: 'project-1' }],
    });

    useListProjects({
      page: 2,
      page_size: 30,
      q: 'search',
      status: 'active',
    });

    const queryConfig = getQueryConfig();
    expect(queryConfig.queryKey).toEqual(
      createGetQueryKey('/api/v1/project/', {
        query: {
          page: 2,
          page_size: 30,
          q: 'search',
          status: 'active',
        },
      }),
    );

    await queryConfig.queryFn();

    expect(getApiV1ProjectQueryOptionsMock).toHaveBeenCalledWith(
      {
        params: {
          page: 2,
          page_size: 30,
          q: 'search',
          status: 'active',
        },
      },
      {
        client: kubbAuthRequestClientMock,
      },
    );
    expect(generatedListProjectsQueryFnMock).toHaveBeenCalled();
  });

  it('useGetProject keeps disabled behavior and still wires generated query options', async () => {
    useGetProject();

    let queryConfig = getQueryConfig();
    expect(queryConfig.enabled).toBe(false);
    expect(queryConfig.queryKey).toEqual([{ url: '/api/v1/project/:project_id/', params: { project_id: '' } }]);

    jest.clearAllMocks();
    useQueryMock.mockReturnValue(createQueryResult());
    getApiV1ProjectProjectIdQueryOptionsMock.mockReturnValue({
      queryFn: generatedGetProjectQueryFnMock,
    });
    generatedGetProjectQueryFnMock.mockResolvedValue({
      data: { id: 'project-9' },
    });

    useGetProject('project-9');

    queryConfig = getQueryConfig();
    expect(queryConfig.enabled).toBe(true);
    await queryConfig.queryFn();
    expect(getApiV1ProjectProjectIdQueryOptionsMock).toHaveBeenCalledWith(
      {
        project_id: 'project-9',
      },
      {
        client: kubbAuthRequestClientMock,
      },
    );
    expect(generatedGetProjectQueryFnMock).toHaveBeenCalled();
  });

  it('useProjectUsers keeps query key contract and uses generated query options', async () => {
    generatedProjectUsersQueryFnMock.mockResolvedValue({
      data: [{ id: 'user-1' }],
    });

    useProjectUsers('project-3', 'john', true);

    const queryConfig = getQueryConfig();
    expect(queryConfig.enabled).toBe(true);
    expect(queryConfig.queryKey).toEqual(
      createGetQueryKey('/api/v1/project-user/{project_id}/', {
        path: {
          project_id: 'project-3',
        },
        query: {
          q: 'john',
        },
      }),
    );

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
    expect(generatedProjectUsersQueryFnMock).toHaveBeenCalled();
  });

  it('useCreateProject invalidates projects list on success', () => {
    useCreateProject();

    expect(usePostApiV1ProjectMock).toHaveBeenCalledWith({
      client: {
        client: kubbAuthRequestClientMock,
      },
      mutation: {
        onError: expect.any(Function),
        onSuccess: expect.any(Function),
      },
    });

    const mutationConfig = usePostApiV1ProjectMock.mock.calls[0][0] as GeneratedMutationOptions;
    mutationConfig.mutation.onSuccess?.({}, {});

    expect(invalidateQueriesMock).toHaveBeenCalledWith({
      queryKey: createGetQueryKey('/api/v1/project/'),
    });
  });

  it('useUpdateProject invalidates project details and list on success', () => {
    useUpdateProject();

    const mutationConfig = usePatchApiV1ProjectProjectIdMock.mock.calls[0][0] as GeneratedMutationOptions;
    mutationConfig.mutation.onSuccess?.({}, { project_id: 'project-10', data: {} });

    expect(invalidateQueriesMock).toHaveBeenNthCalledWith(1, {
      queryKey: createGetQueryKey('/api/v1/project/{project_id}/', {
        path: { project_id: 'project-10' },
      }),
    });
    expect(invalidateQueriesMock).toHaveBeenNthCalledWith(2, {
      queryKey: createGetQueryKey('/api/v1/project/'),
    });
  });

  it('useDeleteProject keeps meetings invalidation predicate compatibility', () => {
    useDeleteProject();

    const mutationConfig = useDeleteApiV1ProjectProjectIdMock.mock.calls[0][0] as GeneratedMutationOptions;
    mutationConfig.mutation.onSuccess?.({}, { project_id: 'project-10' });

    const predicateArg = invalidateQueriesMock.mock.calls[1][0] as {
      predicate: (query: { queryKey: unknown[] }) => boolean;
    };
    const predicate = predicateArg.predicate;

    expect(invalidateQueriesMock).toHaveBeenNthCalledWith(1, {
      queryKey: createGetQueryKey('/api/v1/project/'),
    });

    expect(predicate({ queryKey: ['meetings'] })).toBe(true);
    expect(predicate({ queryKey: ['project-meetings', 'project-10'] })).toBe(true);
    expect(predicate({ queryKey: ['project-meetings', 'project-11'] })).toBe(false);
    expect(
      predicate({
        queryKey: createGetQueryKey('/api/v1/project/{project_id}/meeting/', {
          path: { project_id: 'project-10' },
        }),
      }),
    ).toBe(true);
    expect(
      predicate({
        queryKey: createGetQueryKey('/api/v1/project/{project_id}/meeting/', {
          path: { project_id: 'project-11' },
        }),
      }),
    ).toBe(false);
  });

  it('useAddProjectUsers and useUpdateProjectUserRole keep generated hook wiring and invalidation', async () => {
    const addUsersMutation = createMutation();
    usePostApiV1ProjectUserProjectIdAddUsersMock.mockReturnValue(addUsersMutation);

    const addUsersHook = useAddProjectUsers();
    expect(usePostApiV1ProjectUserProjectIdAddUsersMock).toHaveBeenCalledWith({
      client: {
        client: kubbAuthRequestClientMock,
      },
      mutation: {
        onError: expect.any(Function),
        onSuccess: expect.any(Function),
      },
    });

    addUsersHook.addProjectUsers('project-2', ['user-1']);
    expect(addUsersMutation.mutate).toHaveBeenCalledWith({
      project_id: 'project-2',
      data: ['user-1'],
    });

    let mutationConfig = usePostApiV1ProjectUserProjectIdAddUsersMock.mock.calls[0][0] as GeneratedMutationOptions;
    await mutationConfig.mutation.onSuccess?.({}, { project_id: 'project-2', data: ['user-1'] });
    expect(invalidateQueriesMock).toHaveBeenNthCalledWith(1, {
      predicate: expect.any(Function),
    });
    expect(invalidateQueriesMock).toHaveBeenNthCalledWith(2, {
      queryKey: createGetQueryKey('/api/v1/project/{project_id}/', {
        path: { project_id: 'project-2' },
      }),
    });
    const addUsersPredicate = invalidateQueriesMock.mock.calls[0][0].predicate as (
      query: { queryKey: unknown[] },
    ) => boolean;
    expect(
      addUsersPredicate({
        queryKey: createGetQueryKey('/api/v1/project-user/{project_id}/', {
          path: { project_id: 'project-2' },
        }),
      }),
    ).toBe(true);
    expect(
      addUsersPredicate({
        queryKey: createGetQueryKey('/api/v1/project-user/{project_id}/', {
          path: { project_id: 'project-3' },
        }),
      }),
    ).toBe(false);

    jest.clearAllMocks();
    const updateRoleMutation = createMutation();
    usePatchApiV1ProjectUserProjectIdUserIdRoleMock.mockReturnValue(updateRoleMutation);

    const updateRoleHook = useUpdateProjectUserRole();
    expect(usePatchApiV1ProjectUserProjectIdUserIdRoleMock).toHaveBeenCalledWith({
      client: {
        client: kubbAuthRequestClientMock,
      },
      mutation: {
        onError: expect.any(Function),
        onSuccess: expect.any(Function),
      },
    });

    updateRoleHook.updateUserRole('project-2', 'user-2', { role: 'admin' });
    expect(updateRoleMutation.mutate).toHaveBeenCalledWith({
      project_id: 'project-2',
      user_id: 'user-2',
      data: { role: 'admin' },
    });

    mutationConfig = usePatchApiV1ProjectUserProjectIdUserIdRoleMock.mock.calls[0][0] as GeneratedMutationOptions;
    await mutationConfig.mutation.onSuccess?.({}, { project_id: 'project-2', user_id: 'user-2', data: { role: 'admin' } });
    expect(invalidateQueriesMock).toHaveBeenNthCalledWith(1, {
      predicate: expect.any(Function),
    });
    expect(invalidateQueriesMock).toHaveBeenNthCalledWith(2, {
      queryKey: createGetQueryKey('/api/v1/project/{project_id}/', {
        path: { project_id: 'project-2' },
      }),
    });
  });

  it('useDeleteProjectUser keeps mutate wrappers and kubb delete call', async () => {
    const mutation = createMutation();
    useDeleteApiV1ProjectUserProjectIdUserIdMock.mockReturnValue(mutation);

    const hook = useDeleteProjectUser();

    expect(useDeleteApiV1ProjectUserProjectIdUserIdMock).toHaveBeenCalledWith({
      client: {
        client: kubbAuthRequestClientMock,
      },
      mutation: {
        onError: expect.any(Function),
        onSuccess: expect.any(Function),
      },
    });

    const mutationConfig = useDeleteApiV1ProjectUserProjectIdUserIdMock.mock.calls[0][0] as GeneratedMutationOptions;
    await mutationConfig.mutation.onSuccess?.({}, { project_id: 'project-7', user_id: 'user-9' });
    expect(invalidateQueriesMock).toHaveBeenNthCalledWith(1, {
      predicate: expect.any(Function),
    });
    expect(invalidateQueriesMock).toHaveBeenNthCalledWith(2, {
      queryKey: createGetQueryKey('/api/v1/project/{project_id}/', {
        path: { project_id: 'project-7' },
      }),
    });

    hook.deleteProjectUser('project-7', 'user-9');
    expect(mutation.mutate).toHaveBeenCalledWith({
      project_id: 'project-7',
      user_id: 'user-9',
    });

    await hook.deleteProjectUserAsync('project-7', 'user-9');
    expect(mutation.mutateAsync).toHaveBeenCalledWith({
      project_id: 'project-7',
      user_id: 'user-9',
    });
  });
});
