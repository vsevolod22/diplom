import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui';
import { cn, getInitials } from '@/shared/utils';
import { CircleUserRound, Mail, MoreVertical } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import UserField from './UserField';

interface UserCardProps {
  full_name: string;
  email: string;
  spec: string;
  role: string;
  image_url?: string;
  onEdit?: () => void;
  onDelete?: () => void;
}
/**
 * Показывает карточку участника компании с действиями редактирования и удаления.
 * @param props Данные участника и обработчики действий карточки.
 * @returns Карточку пользователя для страницы компании.
 */
export const UserCard = ({
  full_name,
  email,
  spec,
  role,
  image_url,
  onEdit,
  onDelete,
}: UserCardProps) => {
  const { t } = useTranslation('company');
  const hasActions = Boolean(onEdit || onDelete);
  const specLabel = spec && spec.trim().length > 0 ? spec : t('user_card.no_position');

  return (
    <article
      className={cn('group flex flex-col gap-3.5 rounded-2xl bg-fill-secondary p-5 light:bg-white')}
    >
      <div className="flex justify-between">
        <div className="flex flex-col gap-2">
          <Avatar className="size-10 rounded-xl">
            <AvatarImage src={image_url} alt={full_name} />
            <AvatarFallback className="rounded-full bg-fill-quaternary font-semibold text-[10px] text-text-secondary">
              {getInitials(full_name)}
            </AvatarFallback>
          </Avatar>
          <p className="font-medium text-sm leading-5">{full_name}</p>
        </div>
        <div className="flex h-5 items-center gap-1">
          <span className="rounded-full bg-primary px-2.5 py-0.5 font-medium text-xs text-on-primary">
            {role}
          </span>
          {hasActions && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="h-6 w-5"
                  aria-label={t('user_card.actions')}
                >
                  <MoreVertical className="size-5 text-text-secondary" strokeWidth={2} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {onEdit && (
                  <DropdownMenuItem onSelect={onEdit} className="text-xs">
                    {t('user_card.edit')}
                  </DropdownMenuItem>
                )}
                {onDelete && (
                  <DropdownMenuItem variant="destructive" onSelect={onDelete} className="text-xs">
                    {t('user_card.delete')}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <UserField icon={Mail} isLucide label={t('user_card.email')} value={email} />
        <UserField icon={CircleUserRound} isLucide label={t('user_card.position')} value={specLabel} />
      </div>
    </article>
  );
};

export default UserCard;
