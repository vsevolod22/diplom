import type { ProjectStatus } from '@/shared/api/kubb/types';
import type { ProjectTab } from '../types';

export const statusFilterByTab: Record<ProjectTab, ProjectStatus | undefined> = {
  new: 'active',
  all: 'frozen',
  archive: 'archive',
};
