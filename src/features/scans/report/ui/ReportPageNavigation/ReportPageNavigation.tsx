import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/shared/ui/actions/Button';
import './report-page-navigation.css';

type Props = {
  label: string;
  position: 'top' | 'bottom';
  pending: boolean;
  blocked: boolean;
} & (
  | { mode: 'numbered'; pageIndex: number; pageCount: number; onGoToPage: (index: number) => void }
  | {
      mode: 'cursor';
      canGoBack: boolean;
      canGoForward: boolean;
      onPrevious: (trigger: HTMLButtonElement) => void;
      onNext: (trigger: HTMLButtonElement) => void;
    }
);

type Direction = 'previous' | 'next';

export function ReportPageNavigation(props: Props) {
  const { label, position, pending, blocked } = props;
  const [focusedDirection, setFocusedDirection] = useState<Direction | null>(null);

  function directionButton(
    direction: Direction,
    available: boolean,
    activate: (trigger: HTMLButtonElement) => void,
  ) {
    // Native disabled blurs the focused arrow when a request starts or reaches the edge.
    // Keep focus until the user moves on, without adding an unavailable arrow to the tab order.
    const focused = focusedDirection === direction;
    const disabled = blocked || (!focused && (!available || (pending && props.mode === 'cursor')));

    return {
      disabled,
      'aria-disabled': (!disabled && (pending || !available)) || undefined,
      tabIndex: available ? undefined : -1,
      onFocus: () => setFocusedDirection(direction),
      onBlur: () => setFocusedDirection(null),
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        if (!blocked && !pending && available) {
          activate(event.currentTarget);
        }
      },
    };
  }

  if (props.mode === 'numbered') {
    const { pageIndex, pageCount, onGoToPage } = props;
    const indexes = Array.from({ length: pageCount }, (_, index) => index).filter(
      (index) => index === 0 || index === pageCount - 1 || Math.abs(index - pageIndex) <= 1,
    );

    // Native pending disable blurs the focused button; Go/request guards reject repeated activation.
    return (
      <nav
        className="scan-report-numbered-pages"
        aria-label={`Пагинация ${label} · ${position === 'top' ? 'сверху' : 'снизу'}`}
      >
        <button
          type="button"
          aria-label="Предыдущая страница"
          {...directionButton('previous', pageIndex > 0, () => onGoToPage(pageIndex - 1))}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        {indexes.map((index, i) => (
          <span key={index}>
            {i > 0 && index > indexes[i - 1] + 1 ? (
              <span className="scan-report-page-gap" aria-hidden="true">
                …
              </span>
            ) : null}
            <button
              type="button"
              aria-label={`Страница ${index + 1}`}
              aria-current={index === pageIndex ? 'page' : undefined}
              disabled={blocked}
              aria-disabled={pending || undefined}
              onClick={() => onGoToPage(index)}
            >
              {index + 1}
            </button>
          </span>
        ))}
        <button
          type="button"
          aria-label="Следующая страница"
          {...directionButton('next', pageIndex + 1 < pageCount, () => onGoToPage(pageIndex + 1))}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </nav>
    );
  }

  const { canGoBack, canGoForward, onPrevious, onNext } = props;

  return (
    <nav
      className="scan-report-pages__controls"
      aria-label={`Пагинация ${label} · ${position === 'top' ? 'сверху' : 'снизу'}`}
    >
      <strong>Страницы {label}</strong>
      <Button type="button" variant="secondary" {...directionButton('previous', canGoBack, onPrevious)}>
        Назад · {label}
        {position === 'top' ? ' · сверху' : ''}
      </Button>
      <Button type="button" variant="secondary" {...directionButton('next', canGoForward, onNext)}>
        Далее · {label}
        {position === 'top' ? ' · сверху' : ''}
      </Button>
    </nav>
  );
}
