import type { ReactNode } from 'react';
import { cn } from '@/shared/utils';

interface AdminSupportTicketDetailSectionProps {
  children: ReactNode;
  className?: string;
  title: string;
}

export const AdminSupportTicketDetailSection = ({
  children,
  className,
  title,
}: AdminSupportTicketDetailSectionProps) => {
  return (
    <section
      className={cn('rounded-2xl border border-fill-quaternary/70 bg-background-secondary px-4 py-3', className)}
    >
      <div className="text-xs uppercase tracking-[0.14em] text-text-secondary">{title}</div>
      <div className="mt-1">{children}</div>
    </section>
  );
};
