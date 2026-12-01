jest.mock('@/shared/api/kubb', () => ({
  getApiV1ProjectQueryKey: (params?: Record<string, unknown>) => [{ url: '/api/v1/project/' }, ...(params ? [params] : [])],
  getApiV1ProjectProjectIdQueryKey: ({ project_id }: { project_id: string }) => [
    { url: '/api/v1/project/:project_id/', params: { project_id } },
  ],
  getApiV1ProjectUserProjectIdQueryKey: (
    { project_id }: { project_id: string },
    params: { q?: string },
  ) => [{ url: '/api/v1/project-user/:project_id/', params: { project_id } }, params],
}));

const {
  extractProjectIdFromQueryKey,
  isProjectMeetingsQueryKey,
  isProjectUsersQueryKey,
  projectQueryKeys,
} = require('@/features/projects/model/api/project-query-keys');
const { createGetQueryKey } = require('@/shared/api/query-key-utils');

describe('projectQueryKeys', () => {
  it('keeps list/detail/users key contract', () => {
    expect(projectQueryKeys.listBase()).toEqual(createGetQueryKey('/api/v1/project/'));
    expect(projectQueryKeys.detail('project-1')).toEqual(
      createGetQueryKey('/api/v1/project/{project_id}/', {
        path: { project_id: 'project-1' },
      }),
    );
    expect(projectQueryKeys.users('project-1', 'john')).toEqual(
      createGetQueryKey('/api/v1/project-user/{project_id}/', {
        path: { project_id: 'project-1' },
        query: { q: 'john' },
      }),
    );
  });

  it('matches users keys by project id', () => {
    const usersKey = createGetQueryKey('/api/v1/project-user/{project_id}/', {
      path: { project_id: 'project-7' },
    });

    expect(isProjectUsersQueryKey(usersKey, 'project-7')).toBe(true);
    expect(isProjectUsersQueryKey(usersKey, 'project-8')).toBe(false);
  });

  it('supports path and legacy project meetings keys', () => {
    const pathKey = createGetQueryKey('/api/v1/project/{project_id}/meeting/', {
      path: { project_id: 'project-10' },
    });
    const legacyKey = ['project-meetings', 'project-10', 'created_at', 'desc', 10] as const;

    expect(isProjectMeetingsQueryKey(pathKey, 'project-10')).toBe(true);
    expect(isProjectMeetingsQueryKey(pathKey, 'project-11')).toBe(false);
    expect(isProjectMeetingsQueryKey(legacyKey, 'project-10')).toBe(true);
    expect(isProjectMeetingsQueryKey(legacyKey, 'project-11')).toBe(false);
    expect(extractProjectIdFromQueryKey(legacyKey)).toBe('project-10');
  });
});
