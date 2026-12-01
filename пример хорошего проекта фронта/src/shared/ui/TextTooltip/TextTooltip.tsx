import { cn } from '@/shared/utils';
import * as RadixTooltip from '@radix-ui/react-tooltip';
import { cva } from 'class-variance-authority';

import React from 'react';

type TooltipSide = 'top' | 'right' | 'bottom' | 'left';
type TooltipTheme = 'primary' | 'black';

interface TextTooltipProps {
  /** Текст (или любой JSX) для отображения внутри тултипа */
  content: React.ReactNode;
  /** Элемент, к которому "привязан" тултип */
  children: React.ReactNode;
  /** Сторона тултипа относительно триггера. */
  side?: TooltipSide;
  /** Задержка открытия тултипа, мс */
  delayDuration?: number;
  /** Тема оформления тултипа */
  theme?: TooltipTheme;
  /** Отступ между триггером и тултипом. По умолчанию 8px */
  sideOffset?: number;
  /** Дополнительные классы, если нужно */
  className?: string;
  /** Состояние отображения тултипа из вне */
  open?: boolean;
}

export const tooltipContentStyles = cva(
  'pointer-events-none z-50 overflow-hidden rounded-sm px-1.5 py-1 text-sm font-medium leading-tight shadow-sm data-[side=bottom]:animate-slide-in-from-bottom data-[side=top]:animate-dropdown-enter-from-top',
  {
    variants: {
      theme: {
        primary: 'bg-primary text-white',
        black: 'bg-black text-white',
      },
    },
    defaultVariants: {
      theme: 'primary',
    },
  },
);

/**
 * Tooltip обёртка над Radix-UI.
 */
export const TextTooltip = ({
  content,
  children,
  side = 'top',
  delayDuration = 100,
  theme,
  sideOffset = 8,
  open,
  className,
}: TextTooltipProps) => {
  return (
    <RadixTooltip.Provider delayDuration={delayDuration}>
      <RadixTooltip.Root open={open}>
        {/* Trigger asChild, чтобы не создавать лишний элемент-обёртку. */}
        <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>

        <RadixTooltip.Portal>
          <RadixTooltip.Content
            side={side}
            sideOffset={sideOffset}
            className={cn(tooltipContentStyles({ theme }), className)}
          >
            {content}
          </RadixTooltip.Content>
        </RadixTooltip.Portal>
      </RadixTooltip.Root>
    </RadixTooltip.Provider>
  );
};
