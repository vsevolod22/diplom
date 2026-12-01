import { cn } from '@/shared/utils';

import type { ComponentType, SVGProps } from 'react';

export type IntegrationIconComponent = ComponentType<SVGProps<SVGSVGElement>>;

// Пропсы логотипа интеграции: либо SVG-иконка, либо текстовый fallback.
export interface IntegrationLogoProps {
  label?: string;
  className?: string;
  icon?: IntegrationIconComponent;
}

// Рендерит иконку интеграции или текстовую заглушку, если SVG нет.
export const IntegrationLogo = ({ label, className, icon: Icon }: IntegrationLogoProps) => {
  if (Icon) {
    return <Icon className={cn('size-11 shrink-0', className)} />;
  }

  return (
    <div
      className={cn(
        'flex size-11 items-center justify-center rounded-2xl bg-primary/10 font-semibold text-primary uppercase',
        className,
      )}
    >
      {label}
    </div>
  );
};
