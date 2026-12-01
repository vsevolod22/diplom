import type { LucideIcon } from 'lucide-react';
import { memo } from 'react';
import type { FunctionComponent, ReactNode, SVGProps } from 'react';

interface MeetingMetaItemProps {
  icon: LucideIcon | FunctionComponent<SVGProps<SVGSVGElement>>;
  text: ReactNode;
  isLucide?: boolean;
}

const MeetingMetaItemComponent = ({ icon: Icon, text, isLucide }: MeetingMetaItemProps) => (
  <span className="inline-flex items-center gap-2 text-sm lg:text-base font-medium lg:font-semibold text-text-tertiary">
    <Icon className={`size-5 lg:size-6 ${!isLucide ? 'fill-foreground' : ''}`} />
    {text}
  </span>
);

/**
 * Показывает одну строку метаданных встречи с иконкой и значением.
 * Возвращает мемоизированный JSX элемента метаданных.
 */
export const MeetingMetaItem = memo(MeetingMetaItemComponent);
MeetingMetaItem.displayName = 'MeetingMetaItem';
