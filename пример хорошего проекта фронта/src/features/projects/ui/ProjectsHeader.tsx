import { useIsMobile } from '@/shared/hooks';
import { Button, InputGroup, InputGroupAddon, InputGroupInput } from '@/shared/ui';
import { Plus, SearchIcon } from 'lucide-react';
import { ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';

interface ProjectsHeaderProps {
  title?: string;
  addButtonLabel?: string;
  searchPlaceholder?: string;
  onAddProject?: () => void;
  searchValue?: string;
  onSearchChange: (value: string) => void;
}

/**
 * Рендерит заголовок списка проектов с поиском и кнопкой создания.
 * @returns JSX адаптивной шапки для страницы проектов.
 */
export const ProjectsHeader = ({
  title,
  addButtonLabel,
  searchPlaceholder,
  onAddProject,
  searchValue = '',
  onSearchChange,
}: ProjectsHeaderProps) => {
  const isMobile = useIsMobile();
  const { t } = useTranslation('project');
  // Подставляет локализованные значения, если пропсы не переданы.
  const resolvedTitle = title ?? t('header.title');
  const resolvedAddButtonLabel = addButtonLabel ?? t('header.add');
  const resolvedSearchPlaceholder = searchPlaceholder ?? t('header.search_placeholder');

  return (
    <div className="flex w-full flex-col items-center justify-between sm:flex-row">
      {isMobile && (
        <div className="flex w-full flex-col gap-4">
          <div className="flex justify-between">
            <div className="font-inter font-semibold text-[1.75rem] lg:text-4xl text-text-tertiary leading-10">
              {resolvedTitle}
            </div>
            <Button onClick={onAddProject} className="bg-primary hover:bg-primary-hover">
              {resolvedAddButtonLabel}
              <Plus className="h-4 w-4" strokeWidth={2.5} />
            </Button>
          </div>
          <InputGroup>
            <InputGroupAddon>
              <SearchIcon className="size-5 text-text-secondary" />
            </InputGroupAddon>
            <InputGroupInput
              placeholder={resolvedSearchPlaceholder}
              value={searchValue}
              onChange={(event: ChangeEvent<HTMLInputElement>) => onSearchChange(event.target.value)}
            />
          </InputGroup>
        </div>
      )}
      {!isMobile && (
        <>
          <div className="font-inter font-semibold text-4xl text-text-tertiary leading-10">
            {resolvedTitle}
          </div>
          <div className="flex items-center justify-end gap-3">
            <div className="max-w-72">
              <InputGroup>
                <InputGroupAddon>
                  <SearchIcon className="size-5 text-text-secondary" />
                </InputGroupAddon>
                <InputGroupInput
                  placeholder={resolvedSearchPlaceholder}
                  value={searchValue}
                  onChange={(event: ChangeEvent<HTMLInputElement>) => onSearchChange(event.target.value)}
                />
              </InputGroup>
            </div>
            <Button onClick={onAddProject} className="bg-primary hover:bg-primary-hover">
              {resolvedAddButtonLabel}
              <Plus className="h-4 w-4" strokeWidth={2.5} />
            </Button>
          </div>
        </>
      )}
    </div>
  );
};
