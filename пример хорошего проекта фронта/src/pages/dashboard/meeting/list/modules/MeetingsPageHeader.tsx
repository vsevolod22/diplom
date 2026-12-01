import SearchIcon from '@/assets/icons/Search.svg?react';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, InputGroup, InputGroupAddon, InputGroupInput } from '@/shared/ui';
import { Plus, Upload, Users } from 'lucide-react';
import type { TFunction } from 'i18next';

interface MeetingsPageHeaderProps {
  t: TFunction<['meetings', 'main', 'global']>;
  search: string;
  onSearchChange: (value: string) => void;
  onStartMeeting: () => void;
  onUploadMeeting: () => void;
}

/**
 * Отрисовывает шапку страницы встреч с поиском и меню добавления.
 * Принимает переводчик, значение поиска и callbacks действий, возвращает JSX header.
 */
export const MeetingsPageHeader = ({
  t,
  search,
  onSearchChange,
  onStartMeeting,
  onUploadMeeting,
}: MeetingsPageHeaderProps) => {
  const renderActionsMenu = (triggerClassName: string) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className={triggerClassName}>
          <span className="font-semibold text-sm">{t('global:common.add')}</span>
          <Plus className="size-4.5" strokeWidth={2} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} size="lg" className="max-sm:max-w-60 max-sm:p-3">
        <DropdownMenuItem size="lg" className="justify-start" onSelect={onStartMeeting}>
          <Users className="size-6" />
          <span>{t('meetings:list.actions.start_meeting')}</span>
        </DropdownMenuItem>
        <DropdownMenuItem size="lg" className="justify-start" onSelect={onUploadMeeting}>
          <Upload className="size-6" />
          <span>{t('main:actions.upload_meeting')}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between lg:gap-0">
      <div className="flex justify-between">
        <h2 className="font-semibold text-3xl text-text-quaternary leading-8 lg:text-4xl lg:leading-10">
          {t('meetings:list.title')}
        </h2>
        {renderActionsMenu('flex items-center gap-2 lg:hidden')}
      </div>
      <div className="items-center gap-3 flex">
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon className="size-5 text-text-secondary" />
          </InputGroupAddon>
          <InputGroupInput placeholder={t('meetings:list.search_placeholder')} value={search} onChange={(event) => onSearchChange(event.target.value)} />
        </InputGroup>
        {renderActionsMenu('flex items-center gap-2 hidden lg:flex')}
      </div>
    </header>
  );
};
