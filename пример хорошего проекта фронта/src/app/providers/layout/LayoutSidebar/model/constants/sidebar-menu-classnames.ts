const SIDEBAR_MENU_BUTTON_BASE_CLASS = [
  'flex items-center gap-2.5',
  'h-12 rounded-[0.625rem] p-3',
  'hover:bg-hover-primary hover:text-foreground data-[active=true]:bg-fill-secondary data-[active=true]:font-semibold data-[active=true]:text-foreground data-[active=true]:hover:bg-hover-secondary',
  'font-medium text-sm leading-tight lg:font-normal lg:text-base lg:leading-snug',
].join(' ');

const SIDEBAR_NAVIGATION_COLLAPSED_CLASS =
  'group-data-[collapsible=icon]:!p-0 group-data-[collapsible=icon]:!size-12';

const SIDEBAR_SECONDARY_COLLAPSED_CLASS =
  'group-data-[collapsible=icon]:!size-12 group-data-[collapsible=icon]:!p-0';

export const SIDEBAR_NAVIGATION_MENU_BUTTON_CLASS = [
  SIDEBAR_MENU_BUTTON_BASE_CLASS,
  SIDEBAR_NAVIGATION_COLLAPSED_CLASS,
].join(' ');

export const SIDEBAR_SECONDARY_MENU_BUTTON_CLASS = [
  SIDEBAR_MENU_BUTTON_BASE_CLASS,
  'transition-all',
  SIDEBAR_SECONDARY_COLLAPSED_CLASS,
].join(' ');

export const SIDEBAR_FOOTER_MENU_BUTTON_CLASS = ['cursor-pointer', SIDEBAR_SECONDARY_MENU_BUTTON_CLASS].join(' ');

export const SIDEBAR_MENU_ICON_CLASS = 'fill-foreground group-data-[collapsible=icon]:ml-4';

export const SIDEBAR_MENU_LABEL_CLASS =
  'text-nowrap leading-tight group-data-[collapsible=icon]:ml-4';
