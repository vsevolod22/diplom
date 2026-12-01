import Copy from '@/assets/icons/Copy.svg?react';
import Pencil from '@/assets/icons/Pencil.svg?react';
import Share from '@/assets/icons/Share.svg?react';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, InputGroup, InputGroupAddon, InputGroupInput } from '@/shared/ui';
import { EllipsisVertical, SearchIcon } from 'lucide-react';
import { ExportInsightsDialog } from '../ui/ExportInsightsDialog';
import type { MeetingInsightsHeaderProps } from './MeetingInsightsTabs.types';

/**
 * Отрисовывает заголовок блока вкладок инсайтов с опциональным действием справа.
 * Принимает заголовок и action, возвращает JSX шапки табов.
 */
export const MeetingInsightsTabsHeader = ({
  tabsList,
  activeTab,
  isEditing,
  canUseEditing,
  search,
  placeholder,
  isXs,
  canExport,
  meetingId,
  meetingTitle,
  meetingUrl,
  todoIds,
  exportTriggerRef,
  t,
  onSearchChange,
  onCopy,
  onRequestEdit,
  onOpenExportDialog,
}: MeetingInsightsHeaderProps) => {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between border-fill-quaternary border-b">
        <div className="flex items-end gap-4">{tabsList}</div>
        <div className="flex gap-3 pt-1.5 pb-1 md:pb-3">
          {isXs ? (
            <>
              <ExportInsightsDialog
                meetingId={meetingId}
                meetingTitle={meetingTitle}
                meetingUrl={meetingUrl}
                todoIds={todoIds}
                trigger={
                  <button
                    ref={exportTriggerRef}
                    type="button"
                    className="sr-only"
                    aria-hidden="true"
                    tabIndex={-1}
                    disabled={!canExport}
                  />
                }
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 p-0"
                    aria-label={t('view.insights.actions.menu')}
                  >
                    <EllipsisVertical className="size-5 text-text-secondary" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-44">
                  <DropdownMenuItem
                    disabled={!canExport}
                    onSelect={(e) => {
                      e.preventDefault();
                      onOpenExportDialog();
                    }}
                  >
                    {t('edit_review.actions.export')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={(e) => {
                      e.preventDefault();
                      onCopy();
                    }}
                  >
                    {t('edit_review.actions.copy')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={(e) => {
                      e.preventDefault();
                      onRequestEdit();
                    }}
                  >
                    {t('edit_review.actions.edit')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <>
              <ExportInsightsDialog
                meetingId={meetingId}
                meetingTitle={meetingTitle}
                meetingUrl={meetingUrl}
                todoIds={todoIds}
                trigger={
                  <Button
                    ref={exportTriggerRef}
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 p-0"
                    type="button"
                    disabled={!canExport}
                    aria-label={t('view.insights.actions.share')}
                  >
                    <Share className="text-text-foreground transition-colors duration-150 group-hover:text-foreground" />
                  </Button>
                }
              />
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 p-0"
                type="button"
                onClick={onCopy}
                aria-label={t('view.insights.copy_tab_aria')}
              >
                <Copy className="text-text-foreground transition-colors duration-150 group-hover:text-foreground" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 p-0"
                type="button"
                onClick={onRequestEdit}
                aria-pressed={isEditing}
                disabled={!canUseEditing && !isEditing}
                aria-label={isEditing ? t('view.insights.edit_button.save') : t('view.insights.edit_button.start')}
              >
                <Pencil className="text-text-foreground transition-colors duration-150 group-hover:text-foreground" />
              </Button>
            </>
          )}
        </div>
      </div>
      <InputGroup className="h-10 light:bg-[#ececec]">
        <InputGroupAddon>
          <SearchIcon className="size-4 text-text-secondary" />
        </InputGroupAddon>
        <InputGroupInput
          placeholder={placeholder}
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          disabled={activeTab === 'summary'}
          className="text-sm"
        />
      </InputGroup>
    </div>
  );
};
