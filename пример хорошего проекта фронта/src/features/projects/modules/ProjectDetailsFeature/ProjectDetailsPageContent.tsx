import { DashboardPageHeader, DashboardPageLayout } from '@/shared/ui/DashboardShell';
import { cn } from '@/shared/utils';
import { useTranslation } from 'react-i18next';
import { Calendar, ChevronDown, Settings } from 'lucide-react';
import type { RefObject } from 'react';
import type {
  ProjectDetailsView,
  ProjectMeetingsSortBy,
  ProjectMeetingsSortDir,
} from '../../model/types/project-details';
import { ProjectMeetingsSection } from './ProjectMeetingsSection';

interface MeetingsSectionProps {
  scrollRef: RefObject<HTMLDivElement | null>;
  isLoading: boolean;
  errorMessage?: string;
  showError: boolean;
  hasNextPage: boolean | undefined;
  showAddActions?: boolean;
  sortBy: ProjectMeetingsSortBy;
  sortDir: ProjectMeetingsSortDir;
  onRetry: () => void;
  onSortChange: (nextSortBy: ProjectMeetingsSortBy) => void;
  setEndRef: (node: HTMLDivElement | null) => void;
  onStartMeeting: () => void;
  onUploadMeeting: () => void;
}

interface HighlightProps {
  title: boolean;
  description: boolean;
}

interface ProjectDetailsPageContentProps {
  project: ProjectDetailsView;
  meetings: MeetingsSectionProps;
  highlight?: HighlightProps;
  onBack: () => void;
  onAccess: () => void;
  onSettings: () => void;
}

export const ProjectDetailsPageContent = ({
  project,
  meetings,
  highlight,
  onBack,
  onAccess,
  onSettings,
}: ProjectDetailsPageContentProps) => {
  const { t } = useTranslation('project');

  return (
    <DashboardPageLayout className="w-full gap-10">
      <DashboardPageHeader
        title={
          <span
            className={cn(
              'inline-block rounded-2xl px-3 py-2 transition-all duration-700',
              highlight?.title &&
                'bg-[rgba(36,99,235,0.14)] ring-1 ring-[rgba(36,99,235,0.45)] shadow-[0_0_0_1px_rgba(36,99,235,0.2),0_0_18px_rgba(36,99,235,0.16)]',
            )}
          >
            {project.title}
          </span>
        }
        onBack={onBack}
        className="gap-4 md:gap-5"
        titleClassName="font-semibold text-3xl md:text-4xl text-text-quaternary leading-10"
      >
        <div className="inline-flex items-center gap-6">
          <div className="flex items-start gap-2">
            <Calendar className="h-5 w-5 md:h-6 md:w-6 text-text-quaternary" />
            <span className="font-normal text-xs md:text-base text-text-quaternary leading-6">{project.dateTime}</span>
          </div>
        </div>
        <p
          className={cn(
            'rounded-2xl px-3 py-2 font-normal text-base text-text-quaternary leading-6 transition-all duration-700',
            highlight?.description &&
              'bg-[rgba(36,99,235,0.14)] ring-1 ring-[rgba(36,99,235,0.45)] shadow-[0_0_0_1px_rgba(36,99,235,0.2),0_0_18px_rgba(36,99,235,0.16)]',
          )}
        >
          {project.description}
        </p>
        <div className="inline-flex items-start gap-4">
          <button
            type="button"
            onClick={onAccess}
            className="flex h-9 items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-button-secondary px-3 py-1.5 transition-colors hover:bg-button-secondary-hover light:bg-[#e5e7e9]"
          >
            <span className="font-medium text-sm text-text-tertiary">{t('details.participants')}</span>
            <ChevronDown className="h-4 w-4 text-text-tertiary" />
          </button>
          <button
            type="button"
            onClick={onSettings}
            className="flex h-9 items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-button-secondary px-3 py-1.5 transition-colors hover:bg-button-secondary-hover light:bg-[#e5e7e9]"
          >
            <span className="font-medium text-sm text-text-tertiary">{t('details.settings')}</span>
            <Settings className="h-4 w-4 text-text-tertiary" />
          </button>
        </div>
      </DashboardPageHeader>
      <ProjectMeetingsSection
        meetings={project.meetings}
        scrollRef={meetings.scrollRef}
        isLoading={meetings.isLoading}
        errorMessage={meetings.errorMessage}
        showError={meetings.showError}
        hasNextPage={meetings.hasNextPage}
        showAddActions={meetings.showAddActions}
        sortBy={meetings.sortBy}
        sortDir={meetings.sortDir}
        onRetry={meetings.onRetry}
        onSortChange={meetings.onSortChange}
        setEndRef={meetings.setEndRef}
        onStartMeeting={meetings.onStartMeeting}
        onUploadMeeting={meetings.onUploadMeeting}
      />
    </DashboardPageLayout>
  );
};
