interface MeetingPlatformBadgeProps {
  platform: string;
}

/**
 * Показывает бейдж платформы встречи.
 * Принимает название платформы и возвращает JSX badge.
 */
export const MeetingPlatformBadge = ({ platform }: MeetingPlatformBadgeProps) => (
  <span className="inline-flex items-center rounded-md bg-button-secondary px-3 py-1 font-semibold text-text-quaternary text-xs uppercase">
    {platform}
  </span>
);
