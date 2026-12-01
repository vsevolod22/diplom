import type { Meeting as MeetingCardType } from '@/features/meetings';
import type { ProjectDTO } from '@/shared/api/kubb/types';
import { basicFormatDate } from '@/shared/utils';

import type { ProjectDetailsView } from '../types/project-details';

interface MapProjectToDetailsViewParams {
  project: ProjectDTO;
  meetings: MeetingCardType[];
  language: string;
  fallbackTitle: string;
  fallbackDescription: string;
}

export const mapProjectToDetailsView = ({
  project,
  meetings,
  language,
  fallbackTitle,
  fallbackDescription,
}: MapProjectToDetailsViewParams): ProjectDetailsView => {
  return {
    id: project.id || '',
    title: project.title || fallbackTitle,
    description: project.desc || fallbackDescription,
    peopleCount: project.members?.length || 0,
    dateTime: basicFormatDate(project.created_at, language) || '—',
    meetings,
  };
};
