import { useProfileUser } from '@/shared/hooks';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/Avatar/Avatar';
import { Loader } from '@/shared/ui/Loader/Loader';
import { cn } from '@/shared/utils';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

type UserAvatarSize = 'sm' | 'md' | 'lg';

interface UserAvatarProps {
  /** Размер аватара */
  size?: UserAvatarSize;
  /** Дополнительные CSS-классы для Avatar */
  className?: string;
  /** Дополнительные CSS-классы для изображения */
  imageClassName?: string;
  /** Дополнительные CSS-классы для fallback */
  fallbackClassName?: string;
  /** Показывать ли лоадер во время загрузки */
  showLoader?: boolean;
  /** Обработчик клика на аватар */
  onClick?: () => void;
}

// TODO: При переходе на разные аккаунты, картинка не меняется до F5 страницы
// TODO: Если аватарка в userLoader не изменилась, не нужно её перезагружать
/**
 * Показывает аватар текущего пользователя с fallback по инициалам и лоадером обновления.
 * Принимает настройки размера и отображения, возвращает JSX аватара профиля.
 */
export const UserAvatar = ({
  size = 'md',
  className,
  imageClassName,
  fallbackClassName,
  showLoader = true,
  onClick,
}: UserAvatarProps) => {
  const { t } = useTranslation('global');
  const { initials, userData, avatarUrl, isAvatarImageLoading, isAvatarImageError } = useProfileUser();
  // Хранит факт успешной отрисовки текущего изображения аватара.
  const [isImageDisplayed, setIsImageDisplayed] = useState(false);

  const isAvatarUpdating = !isAvatarImageError && (isAvatarImageLoading || (avatarUrl && !isImageDisplayed));

  // Сбрасывает флаг отображения при смене URL аватара.
  useEffect(() => {
    if (!avatarUrl) {
      setIsImageDisplayed(true);
      return;
    }
    setIsImageDisplayed(false);
  }, [avatarUrl]);

  // Разрешает fallback, если загрузка изображения завершилась ошибкой.
  useEffect(() => {
    if (isAvatarImageError) {
      setIsImageDisplayed(true);
    }
  }, [isAvatarImageError]);

  return (
    <Avatar size={size} className={cn('relative', className)} onClick={onClick}>
      <AvatarImage
        key={avatarUrl ?? 'fallback'}
        className={cn('object-cover', imageClassName)}
        src={avatarUrl || userData?.image_url || undefined}
        alt={t('user_avatar.alt')}
        onLoad={() => setIsImageDisplayed(true)}
        onError={() => setIsImageDisplayed(true)}
      />
      <AvatarFallback
        className={cn('relative bg-fill-quaternary font-semibold text-white uppercase', fallbackClassName)}
      >
        {showLoader && isAvatarUpdating ? (
          <div className="absolute inset-0 grid place-content-center">
            <Loader theme="white" size="small" classNameIcon={size === 'lg' ? 'size-6' : 'size-4'} />
          </div>
        ) : (
          initials
        )}
      </AvatarFallback>
    </Avatar>
  );
};
