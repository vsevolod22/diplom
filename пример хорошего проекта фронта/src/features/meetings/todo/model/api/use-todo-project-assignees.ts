import { useMemo } from 'react';
import { useProjectUsers } from '@/features/projects';
import type { ProjectAssignee, TodoProjectUserRecord } from '../types/project-assignee';

const isProjectUserRecord = (value: unknown): value is TodoProjectUserRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const ensureStringId = (value: unknown): string | null => {
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value.toString();
  }
  return null;
};

const ensureNullableString = (value: unknown): string | null => (typeof value === 'string' ? value : null);

export const toProjectAssignee = (value: unknown): ProjectAssignee | null => {
  if (!isProjectUserRecord(value)) {
    return null;
  }

  const id = ensureStringId(value.user_id ?? value.id);
  if (!id) {
    return null;
  }

  const email = ensureNullableString(value.email);
  const nameCandidate =
    ensureNullableString(value.full_name) ?? ensureNullableString(value.name) ?? email ?? 'Без имени';

  return {
    id,
    name: nameCandidate,
    email,
  };
};

export const mapProjectUsersToAssignees = (users: unknown): ProjectAssignee[] => {
  if (!Array.isArray(users)) {
    return [];
  }

  return users
    .map((user) => toProjectAssignee(user))
    .filter((user): user is ProjectAssignee => Boolean(user));
};

export const useTodoProjectAssignees = (projectId?: string | null) => {
  const { users, isLoading } = useProjectUsers(projectId ?? undefined);
  const projectAssignees = useMemo(() => mapProjectUsersToAssignees(users), [users]);

  return {
    projectAssignees,
    isProjectUsersLoading: isLoading,
  };
};
