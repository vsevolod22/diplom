jest.mock('@/features/auth', () => ({
  useCurrentUser: jest.fn(),
}));

jest.mock('@/features/company', () => ({
  useListCompanyUsers: jest.fn(),
}));

jest.mock('@/features/projects', () => ({
  useListProjects: jest.fn(),
  useProjectUsers: jest.fn(),
}));

import {
  isMeetingFormProjectRecord,
  toMeetingFormProjectMembers,
  toMeetingFormProjects,
} from '@/features/meetings/form/meeting-form-dialog-dependencies.adapter';

describe('meeting form/dialog dependencies adapter', () => {
  it('keeps only projects with non-empty string id', () => {
    expect(
      toMeetingFormProjects([
        { id: 'project-1', title: 'Roadmap' },
        { id: '  ', title: 'Invalid blank id' },
        { id: null, title: 'Invalid null id' },
        { id: 42, title: 'Invalid non-string id' },
      ]),
    ).toEqual([{ id: 'project-1', title: 'Roadmap' }]);
  });

  it('filters project members to object records only', () => {
    expect(
      toMeetingFormProjectMembers([
        { id: 'user-1', email: 'one@example.com' },
        null,
        undefined,
        'user-2',
        ['user-3'],
        { user_id: 7, full_name: 'Seven' },
      ]),
    ).toEqual([
      { id: 'user-1', email: 'one@example.com' },
      { user_id: 7, full_name: 'Seven' },
    ]);
  });

  it('returns empty arrays for non-array input and validates record shape', () => {
    expect(toMeetingFormProjects(null)).toEqual([]);
    expect(toMeetingFormProjectMembers({})).toEqual([]);

    expect(isMeetingFormProjectRecord({ id: 'project-ok' })).toBe(true);
    expect(isMeetingFormProjectRecord({ id: '' })).toBe(false);
    expect(isMeetingFormProjectRecord({ id: 15 })).toBe(false);
    expect(isMeetingFormProjectRecord('project')).toBe(false);
  });
});
