import type { ReactElement } from 'react';
import { Check, type LucideIcon } from 'lucide-react';

type Props = {
  children: ReactElement;
  icon: LucideIcon;
  title: string;
  description?: string;
};

export function CheckCard({ children, icon: Icon, title, description }: Props) {
  return (
    <label className="scan-checks__card">
      {children}
      <span className="scan-checks__icon" aria-hidden="true">
        <Icon size={16} strokeWidth={1.8} />
      </span>
      <span className="scan-checks__copy">
        <strong>{title}</strong>
        {description ? <small>{description}</small> : null}
      </span>
      <span className="scan-checks__mark" aria-hidden="true">
        <Check size={12} strokeWidth={3} />
      </span>
    </label>
  );
}
