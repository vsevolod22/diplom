import type { PropsWithChildren, ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui';

interface AdminFiltersPanelProps extends PropsWithChildren {
  badge?: ReactNode;
  notice?: ReactNode;
  title: string;
  description: string;
}

export const AdminFiltersPanel = ({
  badge,
  children,
  description,
  notice,
  title,
}: AdminFiltersPanelProps) => {
  return (
    <Card className="gap-0 rounded-[1.5rem] border-fill-quaternary/70 bg-fill-primary/95 py-0">
      <CardHeader className="border-b border-fill-quaternary/70 px-5 py-5">
        <div className={badge ? 'flex flex-wrap items-center gap-2' : undefined}>
          <CardTitle className="text-lg text-text-quaternary">{title}</CardTitle>
          {badge}
        </div>
        <CardDescription className="mt-2 text-sm leading-6 text-text-secondary">
          {description}
        </CardDescription>
      </CardHeader>

      <CardContent className="px-5 py-5">
        {notice ? <div className="mb-4">{notice}</div> : null}
        <div>{children}</div>
      </CardContent>
    </Card>
  );
};
