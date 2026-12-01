import type { PropsWithChildren, ReactNode } from 'react';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/shared/ui';
import { cn } from '@/shared/utils';

type AdminNoticeTone = 'error' | 'info' | 'success' | 'warning';
type AdminNoticeSize = 'md' | 'lg';

interface AdminNoticeProps extends PropsWithChildren {
  action?: ReactNode;
  size?: AdminNoticeSize;
  title?: string;
  tone: AdminNoticeTone;
}

const ADMIN_NOTICE_TONE_CLASS_NAMES: Record<AdminNoticeTone, string> = {
  error: 'border-destructive/30 bg-destructive/10 text-text-tertiary',
  info: 'border-primary/30 bg-primary/10 text-text-tertiary',
  success: 'border-emerald-500/30 bg-emerald-500/10 text-text-tertiary',
  warning: 'border-amber-500/30 bg-amber-500/10 text-text-tertiary',
};

const ADMIN_NOTICE_SIZE_CLASS_NAMES: Record<AdminNoticeSize, string> = {
  md: 'rounded-[1.25rem]',
  lg: 'rounded-[1.5rem]',
};

export const AdminNotice = ({ action, children, size = 'md', title, tone }: AdminNoticeProps) => {
  return (
    <Card
      className={cn(
        'gap-0 border py-0 text-sm shadow-none backdrop-blur-sm',
        ADMIN_NOTICE_TONE_CLASS_NAMES[tone],
        ADMIN_NOTICE_SIZE_CLASS_NAMES[size],
      )}
    >
      {title ? (
        <CardHeader className="px-4 pt-4 pb-0">
          <CardTitle className="text-base text-text-quaternary">{title}</CardTitle>
        </CardHeader>
      ) : null}
      <CardContent className={cn('px-4 leading-6 text-sm text-inherit', title ? 'pt-2 pb-4' : 'py-4')}>
        {children}
      </CardContent>
      {action ? <CardFooter className="px-4 pt-0 pb-4">{action}</CardFooter> : null}
    </Card>
  );
};
