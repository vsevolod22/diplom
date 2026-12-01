import type { ReactNode } from 'react';

interface AdminCompanySettingsSectionProps {
  action?: ReactNode;
  children: ReactNode;
  title: string;
}

export const AdminCompanySettingsSection = ({ action, children, title }: AdminCompanySettingsSectionProps) => {
  return (
    <section className="flex scroll-mt-24 flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-base font-semibold uppercase tracking-wide text-text-primary">{title}</h2>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className="rounded-2xl border border-fill-quaternary/70 bg-background-secondary p-5 sm:p-6">
        {children}
      </div>
    </section>
  );
};
