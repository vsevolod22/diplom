import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { createGetQueryKey } from '@/shared/api/query-key-utils';

const repoRoot = path.resolve(__dirname, '../../../../../');
const userLoaderPath = path.resolve(repoRoot, 'src/app/providers/Router/loader/userLoader.tsx');
const mainPath = path.resolve(repoRoot, 'src/main.tsx');

const createUserLoaderTestContext = async () => {
  const userQueryOptions = {
    queryKey: createGetQueryKey('/api/v1/auth/users/me/'),
    queryFn: jest.fn(),
    staleTime: 1000 * 60 * 5,
  };

  const currentUserQueryOptions = jest.fn(() => userQueryOptions);

  const queryClient = {
    ensureQueryData: jest.fn(),
  };

  const appSessionManager = {
    invalidateSession: jest.fn(),
  };

  jest.doMock('@/features/auth', () => ({ currentUserQueryOptions }));
  jest.doMock('@/shared/api/query-client', () => ({ queryClient }));
  jest.doMock('@/app/session', () => ({ appSessionManager }));

  const { userLoader } = await import('../../../../../src/app/providers/Router/loader/userLoader');

  return {
    userLoader,
    userQueryOptions,
    currentUserQueryOptions,
    queryClient,
    appSessionManager,
  };
};

describe('TASK-013 userLoader session contract', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.restoreAllMocks();
  });

  test('calls session invalidation chain when loader query fails', async () => {
    const context = await createUserLoaderTestContext();
    context.queryClient.ensureQueryData.mockRejectedValueOnce({
      response: {
        status: 401,
        data: { detail: 'Unauthorized' },
      },
    });

    const result = await context.userLoader();

    expect(context.currentUserQueryOptions).toHaveBeenCalledTimes(1);
    expect(context.queryClient.ensureQueryData).toHaveBeenCalledTimes(1);
    expect(context.queryClient.ensureQueryData).toHaveBeenCalledWith(context.userQueryOptions);
    expect(context.appSessionManager.invalidateSession).toHaveBeenCalledTimes(1);
    expect(context.appSessionManager.invalidateSession).toHaveBeenCalledWith({ reason: 'api_401' });
    expect(result).toBeNull();
  });

  test('returns query data and does not invalidate session on success', async () => {
    const context = await createUserLoaderTestContext();
    const userData = { id: 'user-1' };
    context.queryClient.ensureQueryData.mockResolvedValueOnce(userData);

    const result = await context.userLoader();

    expect(result).toEqual(userData);
    expect(context.appSessionManager.invalidateSession).not.toHaveBeenCalled();
  });

  test('does not contain local redirect and delegates auth handling to appSessionManager', () => {
    const userLoaderSource = fs.readFileSync(userLoaderPath, 'utf8');
    const mainSource = fs.readFileSync(mainPath, 'utf8');

    expect(userLoaderSource).not.toContain("redirect('/auth/login')");
    expect(userLoaderSource).toContain("appSessionManager.invalidateSession({ reason: 'api_401' });");
    expect(mainSource).toContain("appSessionManager.invalidateSession({ reason: 'api_401' });");
  });
});
