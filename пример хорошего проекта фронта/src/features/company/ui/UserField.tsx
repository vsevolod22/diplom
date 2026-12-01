import type { ComponentType, SVGProps } from 'react';

type CompanyIconComponent = ComponentType<SVGProps<SVGSVGElement>>;

interface UserFieldProps {
  icon: CompanyIconComponent;
  label: string;
  value: string;
  isLucide?: boolean;
}

/**
 * Отображает строку с иконкой, подписью и значением.
 * @param props Иконка, текст подписи и основное значение поля.
 * @returns Элемент поля для карточек пользователя и роли.
 */
export const UserField = ({ icon: Icon, label, value, isLucide }: UserFieldProps) => (
  <div className="flex items-center gap-2">
    <span
      className="flex h-7.5 w-8.5 items-center justify-center rounded-[10px] bg-button-secondary px-1 py-2.5"
      aria-hidden="true"
    >
      <Icon className={`h-5 w-5 ${!isLucide ? 'fill-foreground' : ''}`} aria-hidden="true" />
    </span>
    <div className="flex flex-col gap-0.5">
      <span className="font-medium text-text-secondary text-xs leading-4 tracking-wide">{label}</span>
      <span className="font-medium text-sm leading-5">{value}</span>
    </div>
  </div>
);

export default UserField;
