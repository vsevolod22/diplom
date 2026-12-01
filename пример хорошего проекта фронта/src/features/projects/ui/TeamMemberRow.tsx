import { Checkbox } from '@/shared/ui';
import { ChevronDown } from 'lucide-react';

interface TeamMemberRowProps {
  id: string;
  name: string;
  role?: string;
  access?: string;
  showCheckbox?: boolean;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  onRoleChange?: (role: string) => void;
  onAccessChange?: (access: string) => void;
}

/**
 * Показывает строку участника проекта в режиме выбора или просмотра.
 * @param showCheckbox Переключает режим выбора, а `role` и `access` задают правую колонку. Возвращает JSX строки участника.
 */
export const TeamMemberRow = ({
  name,
  role,
  access,
  showCheckbox = false,
  checked = false,
  onCheckedChange,
}: TeamMemberRowProps) => {
  return (
    <div className="inline-flex items-center justify-between self-stretch py-2">
      <div className="flex items-center justify-start gap-2.5">
        {showCheckbox && <Checkbox checked={checked} onCheckedChange={onCheckedChange} />}
        {!showCheckbox && <div className="relative h-8 w-8 rounded-lg bg-fill-tertiary" />}
        <div className="font-inter font-medium text-sm text-text-tertiary leading-5">{name}</div>
      </div>

      <div className="flex w-72 items-center justify-between">
        <div className="inline-flex items-center justify-start gap-1">
          <div className="font-inter font-medium text-sm text-text-tertiary leading-5">
            {role || 'Member'}
          </div>
          <div className="-rotate-90 relative h-3.5 w-7 origin-top-left overflow-hidden">
            <ChevronDown className="absolute top-[5.16px] left-[2.34px] h-1.5 w-2.5 text-text-tertiary" />
          </div>
        </div>

        {access && (
          <div className="inline-flex items-center justify-start gap-1">
            <div className="font-inter font-medium text-sm text-text-tertiary leading-5">{access}</div>
            <div className="-rotate-90 relative h-3.5 w-7 origin-top-left overflow-hidden">
              <ChevronDown className="absolute top-[5.16px] left-[2.34px] h-1.5 w-2.5 text-text-tertiary" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
