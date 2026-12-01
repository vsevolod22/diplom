import { ChevronDown } from 'lucide-react';
import type { TFunction } from 'i18next';

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui';

interface MeetingAccessesCellProps {
  accesses: string[];
  t: TFunction<'meetings'>;
}

/**
 * Показывает набор доступов встречи в компактном dropdown.
 * @param accesses Локализованные подписи доступов для текущей встречи.
 * @returns JSX кнопки и списка доступов.
 */
export const MeetingAccessesCell = ({ accesses, t }: MeetingAccessesCellProps) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button
        variant="ghost"
        className="gap-2.5 bg-transparent p-0 text-base hover:bg-transparent hover:text-text-primary active:bg-transparent"
      >
        <span>{t('card.columns.accesses')}</span>
        <ChevronDown />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      {accesses.map((access) => (
        <DropdownMenuItem key={access}>{access}</DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  </DropdownMenu>
);
