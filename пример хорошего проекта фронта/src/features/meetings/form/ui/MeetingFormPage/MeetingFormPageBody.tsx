import type { ReactNode } from 'react';

interface MeetingFormPageBodyProps {
  /** Последовательность визуальных секций формы. */
  children: ReactNode;
}

/**
 * Вертикальный контейнер секций формы с единым межблочным отступом.
 */
export const MeetingFormPageBody = ({ children }: MeetingFormPageBodyProps) => {
  return <div className="flex flex-col gap-6">{children}</div>;
};
