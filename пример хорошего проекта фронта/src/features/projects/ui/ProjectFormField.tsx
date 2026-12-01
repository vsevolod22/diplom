import { Label } from '@/shared/ui';
import type { ReactNode } from 'react';

interface ProjectFormFieldProps {
  label: string;
  required?: boolean;
  error?: string;
  children: ReactNode;
  htmlFor?: string;
}

/**
 * Поле формы проекта с лейблом и ошибкой
 */
export const ProjectFormField = ({
  label,
  required = false,
  error,
  children,
  htmlFor,
}: ProjectFormFieldProps) => {
  return (
    <div className="flex flex-col items-start justify-start gap-3 self-stretch">
      <div className="inline-flex items-start justify-start gap-3 self-stretch">
        <div className="flex flex-1 items-center justify-start gap-2 py-0.5">
          <div className="flex items-center justify-start gap-1">
            <Label htmlFor={htmlFor} className="font-inter font-medium text-sm text-text-tertiary leading-5">
              {label}
            </Label>
            {required && <span className="text-danger text-sm">*</span>}
          </div>
        </div>
      </div>
      {children}
      {error && <span className="text-danger text-xs sm:text-sm">{error}</span>}
    </div>
  );
};
