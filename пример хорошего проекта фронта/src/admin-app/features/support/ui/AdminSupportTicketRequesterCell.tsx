import {
  Avatar,
  AvatarFallback,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/ui';
import { getInitials } from '@/shared/utils';
import { ChevronDown } from 'lucide-react';

interface AdminSupportTicketRequesterCellProps {
  name: string;
  position: string;
  primaryEmail: string;
  secondaryEmail?: string | null;
}

export const AdminSupportTicketRequesterCell = ({
  name,
  position,
  primaryEmail,
  secondaryEmail = null,
}: AdminSupportTicketRequesterCellProps) => {
  const initials = getInitials(name || primaryEmail) || '??';
  const displayName = name || primaryEmail;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="items-center gap-2.5 bg-transparent p-0 text-base hover:bg-transparent hover:text-text-primary active:bg-transparent"
          onClick={(event) => {
            event.stopPropagation();
          }}
        >
          <div className="flex items-center gap-2">
            <Avatar size="sm" className="size-8 rounded-full">
              <AvatarFallback className="rounded-full bg-fill-quaternary font-semibold text-text-secondary text-xs uppercase">
                {initials}
              </AvatarFallback>
            </Avatar>
            <span className="truncate font-medium text-sm text-text-quaternary">{displayName}</span>
          </div>
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        <DropdownMenuItem className="cursor-default gap-2">
          <Avatar size="sm" className="size-8 rounded-full">
            <AvatarFallback className="rounded-full bg-fill-quaternary font-semibold text-text-secondary text-xs uppercase">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-medium text-sm text-text-quaternary">{displayName}</span>
            <span className="truncate text-text-secondary text-xs">{primaryEmail}</span>
            {secondaryEmail ? (
              <span className="truncate text-text-secondary text-xs">Аккаунт: {secondaryEmail}</span>
            ) : null}
            <span className="truncate text-text-secondary text-xs">{position}</span>
          </div>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
