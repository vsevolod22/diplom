import { Badge } from '@/shared/ui/Badge/Badge';
import { Button } from '@/shared/ui/Button/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/shared/ui/DropdownMenu/DropdownMenu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui/Tooltip/Tooltip';
import { cn, useComposedRefs } from '@/shared/utils';

export const resolveMediaPlayerClassName = cn;
export const useMediaPlayerComposedRefs = useComposedRefs;

export const MediaPlayerBadge = Badge;
export const MediaPlayerButton = Button;

export const MediaPlayerDropdownMenu = DropdownMenu;
export const MediaPlayerDropdownMenuContent = DropdownMenuContent;
export const MediaPlayerDropdownMenuItem = DropdownMenuItem;
export const MediaPlayerDropdownMenuLabel = DropdownMenuLabel;
export const MediaPlayerDropdownMenuSub = DropdownMenuSub;
export const MediaPlayerDropdownMenuSubContent = DropdownMenuSubContent;
export const MediaPlayerDropdownMenuSubTrigger = DropdownMenuSubTrigger;
export const MediaPlayerDropdownMenuTrigger = DropdownMenuTrigger;

export const MediaPlayerTooltip = Tooltip;
export const MediaPlayerTooltipContent = TooltipContent;
export const MediaPlayerTooltipTrigger = TooltipTrigger;
