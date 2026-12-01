import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from 'lucide-react';
// TODO: экспортировать наш кастомный хук
import { useTheme } from 'next-themes';
import type { CSSProperties } from 'react';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

const Toaster = ({ toastOptions, ...props }: ToasterProps) => {
  const { theme = 'system' } = useTheme();

  const mergedToastOptions: ToasterProps['toastOptions'] = {
    ...toastOptions,
    className: [
      'rounded-2xl border border-fill-tertiary bg-fill-secondary text-text-quaternary shadow-xl',
      toastOptions?.className,
    ]
      .filter(Boolean)
      .join(' '),
    style: {
      borderRadius: '16px',
      ...(toastOptions?.style ?? {}),
    },
  };

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      position="bottom-left"
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      toastOptions={mergedToastOptions}
      style={
        {
          '--normal-bg': 'var(--fill-secondary)',
          '--normal-text': 'var(--text-quaternary)',
          '--normal-border': 'var(--fill-tertiary)',
          '--border-radius': '1rem',
        } as CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
