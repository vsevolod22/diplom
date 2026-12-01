import type { ComponentType, SVGProps } from 'react';
import { cn } from '@/shared/utils';
import { useTranslation } from 'react-i18next';
import UserField from './UserField';

interface RoleCardPermission {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  scope: string;
  description: string;
}

interface RoleCardProps {
  title: string;
  permissions: RoleCardPermission[];
}
/**
 * Показывает карточку роли компании и список её прав.
 * @param props Заголовок роли и набор отображаемых прав.
 * @returns Карточку роли для страницы компании.
 */
export const RoleCard = ({ title, permissions }: RoleCardProps) => {
  const { t } = useTranslation('company');
  return (
    <article className={cn('group flex flex-col gap-3.5 rounded-2xl bg-fill-secondary p-5 light:bg-white')}>
      <h3 className="font-bold text-lg">{t(title)}</h3>
      <ul role="list" className="flex flex-col gap-4">
        {permissions.map((permission) => (
          <UserField
            key={`${title}-${permission.scope}`}
            icon={permission.icon}
            label={t(permission.scope)}
            value={t(permission.description)}
          />
        ))}
      </ul>
    </article>
  );
};

export default RoleCard;
