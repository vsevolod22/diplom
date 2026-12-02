import { Button } from '@/shared/ui/scan-primitives';
import { ChevronLeft, ChevronRight } from 'lucide-react';

type Props = {
  label: string;
  position: 'top' | 'bottom';
  pending: boolean;
  blocked: boolean;
} & (
  | { mode: 'numbered'; pageIndex: number; pageCount: number; onGoToPage: (index: number) => void }
  | { mode: 'cursor'; canGoBack: boolean; canGoForward: boolean; onPrevious: () => void; onNext: () => void }
);

export function ReportPageNavigation(props: Props) {
  const { label, position, pending, blocked } = props;
  if (props.mode === 'numbered') {
    const { pageIndex, pageCount, onGoToPage } = props;
    const indexes = Array.from({ length: pageCount }, (_, index) => index)
      .filter(index => index === 0 || index === pageCount - 1 || Math.abs(index - pageIndex) <= 1);
    // Native pending disable blurs the focused button; Go/request guards reject repeated activation.
    return <nav className="scan-report-numbered-pages" aria-label={`Пагинация ${label} · ${position === 'top' ? 'сверху' : 'снизу'}`}>
      <button type="button" aria-label="Предыдущая страница" disabled={blocked || pageIndex === 0} aria-disabled={pending || undefined} onClick={() => onGoToPage(pageIndex - 1)}><ChevronLeft size={18} aria-hidden="true" /></button>
      {indexes.map((index, i) => <span key={index}>
        {i > 0 && index > indexes[i - 1] + 1 ? <span className="scan-report-page-gap" aria-hidden="true">…</span> : null}
        <button type="button" aria-label={`Страница ${index + 1}`} aria-current={index === pageIndex ? 'page' : undefined}
          disabled={blocked} aria-disabled={pending || undefined} onClick={() => onGoToPage(index)}>{index + 1}</button>
      </span>)}
      <button type="button" aria-label="Следующая страница" disabled={blocked || pageIndex === pageCount - 1} aria-disabled={pending || undefined} onClick={() => onGoToPage(pageIndex + 1)}><ChevronRight size={18} aria-hidden="true" /></button>
    </nav>;
  }
  const { canGoBack, canGoForward, onPrevious, onNext } = props;
  return (
    <nav className="scan-report-pages__controls" aria-label={`Пагинация ${label} · ${position === 'top' ? 'сверху' : 'снизу'}`}>
      <strong>Страницы {label}</strong>
      <Button type="button" variant="secondary" disabled={pending || blocked || !canGoBack}
        onClick={onPrevious}>
        Назад · {label}{position === 'top' ? ' · сверху' : ''}
      </Button>
      <Button type="button" variant="secondary" disabled={pending || blocked || !canGoForward}
        onClick={onNext}>
        Далее · {label}{position === 'top' ? ' · сверху' : ''}
      </Button>
    </nav>
  );
}
