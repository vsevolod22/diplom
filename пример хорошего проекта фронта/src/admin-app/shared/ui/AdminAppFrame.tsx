import type { PropsWithChildren } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui';

interface AdminAppFrameProps extends PropsWithChildren {
  description: string;
  title: string;
}

export const AdminAppFrame = ({ children, description, title }: AdminAppFrameProps) => {
  return (
    <Card className="relative overflow-hidden gap-0 rounded-[2rem] border-fill-quaternary/70 bg-fill-primary/95 py-0 shadow-[0_20px_60px_rgba(8,15,28,0.18)]">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-primary/60 via-primary/10 to-transparent" />
      <CardHeader className="relative border-b border-fill-quaternary/80 px-6 py-6 sm:px-8 sm:py-8">
        <div className="inline-flex items-center rounded-full border border-fill-quaternary/80 bg-fill-secondary/75 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-text-secondary">
          Раздел admin-app
        </div>
        <CardTitle className="mt-4 font-inter text-2xl tracking-tight text-text-quaternary sm:text-3xl">
          {title}
        </CardTitle>
        <CardDescription className="mt-3 max-w-3xl text-sm leading-6 text-text-secondary sm:text-base">
          {description}
        </CardDescription>
      </CardHeader>
      <CardContent className="relative px-6 py-6 sm:px-8 sm:py-8">{children}</CardContent>
    </Card>
  );
};
