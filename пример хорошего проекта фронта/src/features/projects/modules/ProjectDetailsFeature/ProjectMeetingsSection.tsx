import { MeetingsCard } from '@/features/meetings';
import type { Meeting as MeetingCardType } from '@/features/meetings';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/shared/ui';
import { useTranslation } from 'react-i18next';
import { Plus, Upload, Users } from 'lucide-react';
import type { RefObject } from 'react';
import { ProjectQueryError } from '../../ui/ProjectQueryError';
import type { ProjectMeetingsSortBy, ProjectMeetingsSortDir } from '../../model/types/project-details';

interface ProjectMeetingsSectionProps {
  meetings: MeetingCardType[];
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

export const ProjectMeetingsSection = ({
  meetings,
  scrollRef,
  isLoading,
  errorMessage,
  showError,
  hasNextPage,
  showAddActions = true,
  sortBy,
  sortDir,
  onRetry,
  onSortChange,
  setEndRef,
  onStartMeeting,
  onUploadMeeting,
}: ProjectMeetingsSectionProps) => {
  const { t } = useTranslation('project');

  return (
    <div ref={scrollRef} className="flex-1 min-h-0 md:overflow-auto">
      {showError ? (
        <ProjectQueryError
          message={errorMessage}
          onRetry={onRetry}
          retryLabel={t('actions.retry', { defaultValue: 'Повторить' })}
          className="mb-4"
        />
      ) : null}
      <MeetingsCard
        data={meetings}
        isLoading={isLoading}
        optionalColumns={['actions']}
        cardTitle={t('details.meetings_title')}
        stripedRows={true}
        className="h-full"
        sortState={{ sortBy, sortDir }}
        onSortChange={onSortChange}
        endSlot={hasNextPage ? <div ref={setEndRef} className="mx-auto h-1 w-[80%]" /> : null}
        headerButton={
          showAddActions ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-text-tertiary light:text-white">
                    {t('details.dropdown.add')}
                  </span>
                  <Plus className="size-4.5" strokeWidth={2} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={8} size="lg" className="max-sm:max-w-60 max-sm:p-3">
                <DropdownMenuItem size="lg" className="justify-start" onSelect={onStartMeeting}>
                  <Users className="size-6" />
                  <span>{t('details.dropdown.start')}</span>
                </DropdownMenuItem>
                <DropdownMenuItem size="lg" className="justify-start" onSelect={onUploadMeeting}>
                  <Upload className="size-6" />
                  <span>{t('details.dropdown.upload')}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null
        }
      />
    </div>
  );
};
