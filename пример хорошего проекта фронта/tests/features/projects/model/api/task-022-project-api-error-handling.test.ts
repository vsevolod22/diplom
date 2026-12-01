const useMutationMock = jest.fn();
const invalidateQueriesMock = jest.fn();
const formatErrorMessageMock = jest.fn((detail: unknown) =>
  typeof detail === 'string' ? `formatted:${detail}` : undefined,
);
const parseApiErrorMock = jest.fn();
const toastErrorMock = jest.fn();

jest.mock('@/shared/api/parse-api-error', () => ({
  parseApiError: (...args: unknown[]) => parseApiErrorMock(...args),
}));

jest.mock('@/features/projects/model/api/format-project-error', () => ({
  formatErrorMessage: (...args: unknown[]) => formatErrorMessageMock(...args),
}));

jest.mock('@tanstack/react-query', () => ({
  useMutation: (config: unknown) => useMutationMock(config),
  useQueryClient: () => ({
    invalidateQueries: (...args: unknown[]) => invalidateQueriesMock(...args),
  }),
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

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: { id: 'kubb-auth-client' },
}));

jest.mock('@/features/meetings', () => ({
  isMeetingListQueryKey: () => false,
  isMeetingDetailQueryKey: () => false,
}));

jest.mock('@/shared/api/kubb', () => ({
  usePostApiV1Project: (options: { mutation?: unknown }) => useMutationMock(options.mutation),
  usePatchApiV1ProjectProjectId: (options: { mutation?: unknown }) => useMutationMock(options.mutation),
  useDeleteApiV1ProjectProjectId: (options: { mutation?: unknown }) => useMutationMock(options.mutation),
  usePostApiV1ProjectUserProjectIdAddUsers: (options: { mutation?: unknown }) => useMutationMock(options.mutation),
  usePatchApiV1ProjectUserProjectIdUserIdRole: (options: { mutation?: unknown }) => useMutationMock(options.mutation),
}));

import { useAddProjectUsers } from '@/features/projects/model/api/use-add-project-users';
import { useCreateProject } from '@/features/projects/model/api/use-create-project';
import { useDeleteProject } from '@/features/projects/model/api/use-delete-project';
import { useUpdateProject } from '@/features/projects/model/api/use-update-project';
import { useUpdateProjectUserRole } from '@/features/projects/model/api/use-update-project-user-role';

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

type MutationConfig = {
  onError?: (error: unknown) => void;
};

type HookCase = {
  name: string;
  fallbackMessage: string;
  run: () => { errorMessage?: string };
};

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

const getOnErrorFromCall = (): ((error: unknown) => void) => {
  const config = useMutationMock.mock.calls[0]?.[0] as MutationConfig | undefined;
  if (!config?.onError) {
    throw new Error('Expected onError callback to be provided to useMutation');
  }
  return config.onError;
};

const hookCases: HookCase[] = [
  {
    name: 'useCreateProject',
    fallbackMessage: 'errors.create_project',
    run: () => useCreateProject(),
  },
  {
    name: 'useUpdateProject',
    fallbackMessage: 'errors.update_project',
    run: () => useUpdateProject(),
  },
  {
    name: 'useDeleteProject',
    fallbackMessage: 'errors.delete_project',
    run: () => useDeleteProject(),
  },
  {
    name: 'useAddProjectUsers',
    fallbackMessage: 'errors.add_users',
    run: () => useAddProjectUsers(),
  },
  {
    name: 'useUpdateProjectUserRole',
    fallbackMessage: 'errors.update_role',
    run: () => useUpdateProjectUserRole(),
  },
];

describe('TASK-022 project hooks use parseApiErrorDetail for error handling', () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    useMutationMock.mockReturnValue(createMutation());
    formatErrorMessageMock.mockImplementation((detail: unknown) =>
      typeof detail === 'string' ? `formatted:${detail}` : undefined,
    );
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each(hookCases)('$name keeps fallback toast when parsed detail is missing', ({ run, fallbackMessage }) => {
    parseApiErrorMock.mockReturnValue({ status: 500 });
    formatErrorMessageMock.mockReturnValue(undefined);

    run();

    const rawError = { response: { status: 500 }, message: 'Internal Server Error' };
    getOnErrorFromCall()(rawError);

    expect(parseApiErrorMock).toHaveBeenCalledWith(rawError);
    expect(formatErrorMessageMock).toHaveBeenCalledWith(undefined);
    expect(toastErrorMock).toHaveBeenCalledWith(fallbackMessage);
  });

  it.each(hookCases)('$name keeps toast behavior for 4xx and 5xx errors', ({ run }) => {
    parseApiErrorMock
      .mockReturnValueOnce({ status: 400, detail: 'Bad Request' })
      .mockReturnValueOnce({ status: 500, detail: 'Internal Server Error' });

    run();

    const onError = getOnErrorFromCall();
    onError({ response: { status: 400 }, detail: 'Bad Request' });
    onError({ response: { status: 500 }, detail: 'Internal Server Error' });

    expect(toastErrorMock).toHaveBeenNthCalledWith(1, 'formatted:Bad Request');
    expect(toastErrorMock).toHaveBeenNthCalledWith(2, 'formatted:Internal Server Error');
  });

  it.each(hookCases)('$name builds errorMessage from parsed mutation.error detail', ({ run }) => {
    const mutationError = { response: { status: 400 }, detail: 'Validation failed' };
    useMutationMock.mockReturnValue(
      createMutation({
        isError: true,
        error: mutationError,
      }),
    );
    parseApiErrorMock.mockReturnValue({ status: 400, detail: 'Validation failed' });

    const result = run();

    expect(parseApiErrorMock).toHaveBeenCalledWith(mutationError);
    expect(formatErrorMessageMock).toHaveBeenCalledWith('Validation failed');
    expect(result.errorMessage).toBe('formatted:Validation failed');
  });
});
