import { useOnClickOutside } from '@/shared/hooks';
import { Avatar, AvatarFallback, AvatarImage, Button } from '@/shared/ui';
import { getInitials } from '@/shared/utils';
import { Calendar, MoreVertical } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDeleteDialog } from '../modules/DeleteProject/ConfirmDeleteDialog';
import type { Project, ProjectStatus } from '../model/types';

interface ProjectCardProps {
  project: Project;
  onClick?: () => void;
  onEdit?: (projectId: string) => void;
  onDelete?: (projectId: string) => boolean | void | Promise<boolean | void>;
  isDeletePending?: boolean;
  variant?: 'default' | 'hover';
  showEditAction?: boolean;
}

interface ProjectCardStatusConfig {
  label: string;
  className: string;
}

/**
 * Показывает карточку проекта с меню действий, статусом и списком участников.
 * @param project Данные проекта для отображения.
 * @returns JSX карточки проекта и диалога подтверждения удаления.
 */
export const ProjectCard = ({
  project,
  onClick,
  onEdit,
  onDelete,
  isDeletePending = false,
  variant = 'default',
  showEditAction = true,
}: ProjectCardProps) => {
  const { t } = useTranslation('project');
  // Хранит состояние выпадающего меню действий карточки.
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  // Хранит состояние диалога подтверждения удаления проекта.
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  // Вычисляет подписи и стили статусов для текущей локали.
  const statusConfig = useMemo<Record<ProjectStatus, ProjectCardStatusConfig>>(
    () => ({
      active: {
        label: t('status.active'),
        className: 'bg-status-active text-white',
      },
      frozen: {
        label: t('status.frozen'),
        className: 'bg-status-frozen text-status-frozen-text',
      },
      archive: {
        label: t('status.archive'),
        className: 'bg-fill-tertiary text-text-primary',
      },
    }),
    [t],
  );
  const statusInfo = statusConfig[project.status];
  const additionalMembersCount = project.additionalMembersCount ?? 0;

  const menuRef = useOnClickOutside<HTMLDivElement>(() => {
    setIsMenuOpen(false);
  });

  // Открывает или закрывает контекстное меню карточки.
  const handleMenuClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMenuOpen(!isMenuOpen);
  };

  // Закрывает меню и инициирует редактирование проекта.
  const handleEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMenuOpen(false);
    onEdit?.(project.id);
  };

  // Закрывает меню и открывает подтверждение удаления.
  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMenuOpen(false);
    setIsDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    const isDeleted = await onDelete?.(project.id);

    if (isDeleted !== false) {
      setIsDeleteDialogOpen(false);
    }
  };

  return (
    <>
      <div
        onClick={isDeletePending ? undefined : onClick}
        className={`flex h-40 max-md:w-full min-w-64 flex-col justify-between gap-3 overflow-hidden rounded-xl border border-border p-3 max-md:mb-4 max-md:shrink-0 ${
          isDeletePending ? 'cursor-progress opacity-60' : 'cursor-pointer'
        } ${variant === 'hover' ? 'bg-fill-tertiary' : 'bg-fill-secondary'} transition-colors hover:bg-fill-tertiary light:bg-white light:hover:bg-gray-100`}
      >
        <div className="inline-flex w-full items-start justify-start gap-3.5">
          <div className="inline-flex flex-1 flex-col items-start justify-start gap-2.5">
            <div
              className={`inline-flex items-center justify-start gap-[3px] rounded-lg px-2 py-1.5 ${statusInfo.className}`}
            >
              <div className="font-bold font-inter text-xs leading-none">{statusInfo.label}</div>
            </div>

            <div className="w-full font-bold font-inter text-base text-text-quaternary">{project.title}</div>
          </div>

          <div className="relative" ref={menuRef}>
            <Button
              onClick={handleMenuClick}
              variant="ghost"
              size="icon-sm"
              disabled={isDeletePending}
              className="h-6 w-6 hover:bg-fill-quaternary"
            >
              <MoreVertical className="h-5 w-5 text-text-tertiary" strokeWidth={2} />
            </Button>

            {isMenuOpen && (
              <div className="absolute top-8 right-0 z-10 flex w-40 flex-col overflow-hidden rounded-lg bg-fill-secondary shadow-lg outline outline-1 outline-fill-quaternary">
                {showEditAction ? (
                  <Button
                    onClick={handleEdit}
                    variant="ghost"
                    className="h-auto justify-start gap-2 rounded-none px-3 py-2.5 hover:bg-fill-tertiary"
                  >
                    <span className="font-inter font-medium text-sm text-text-tertiary">
                      {t('card.menu.edit')}
                    </span>
                  </Button>
                ) : null}
                <Button
                  onClick={handleDelete}
                  variant="ghost"
                  className="h-auto justify-start gap-2 rounded-none px-3 py-2.5 hover:bg-fill-tertiary"
                >
                  <span className="font-inter font-medium text-sm">{t('card.menu.delete')}</span>
                </Button>
              </div>
            )}
          </div>
        </div>

        <div className="inline-flex w-full items-center justify-between">
          <div className="flex items-center justify-start gap-[3px] rounded-lg p-1.5 outline outline-1 outline-fill-quaternary outline-offset-[-1px]">
            <Calendar className="h-3 w-3 text-text-tertiary" strokeWidth={2} />
            <div className="font-inter font-medium text-text-tertiary text-xs leading-none">
              {t('card.created_at', { date: project.createdAt })}
            </div>
          </div>

          <div className="flex items-center justify-start gap-1">
            <div className="-space-x-2 flex items-center justify-start">
              {project.teamMembers.slice(0, 4).map((member) => (
                <Avatar key={member.id}>
                  {member.avatar ? (
                    <AvatarImage src={member.avatar} alt={member.name || 'Team member'} />
                  ) : null}
                  <AvatarFallback className="rounded-full bg-fill-quaternary font-semibold text-[10px] text-text-secondary">
                    {getInitials(member.name)}
                  </AvatarFallback>
                </Avatar>
              ))}
            </div>
            {additionalMembersCount > 0 && (
              <div className="font-bold text-[10px] text-text-quaternary">+{additionalMembersCount}</div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDeleteDialog
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        projectName={project.title}
        onConfirm={handleDeleteConfirm}
        isPending={isDeletePending}
      />
    </>
  );
};
