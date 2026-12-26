import type { FormEvent, ReactNode } from 'react';
import { pairSearch, type Pair } from '@/features/scans/comparison/navigation';
import type { scanWorkspacePaths } from '@/features/scans/navigation';
import { compareDemoIds } from '@/shared/api/scans/scanComparisonFixture';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { Alert } from '@/shared/ui/feedback/Alert';
import { Skeleton } from '@/shared/ui/loading/Skeleton';
import { ComparePairForm } from '../../ComparePairForm/ComparePairForm';
import type { useComparisonFeedback } from '../useComparisonFeedback';
import type { ComparisonSelection } from '../useComparisonSelection';

type SelectionProps = {
  history: ComparisonSelection['history'];
  form: ComparisonSelection['form'];
  committed: Pair;
  pending: boolean;
};

type Props = SelectionProps & {
  demo: boolean;
  embedded: boolean;
  paths: ReturnType<typeof scanWorkspacePaths>;
  feedback: ReturnType<typeof useComparisonFeedback>;
  children: ReactNode;
  note: ReactNode;
};

function ComparisonExamples() {
  return (
    <div className="scan-compare__demo">
      <WorkbenchLink to={`?${pairSearch({ a: compareDemoIds.a, b: compareDemoIds.b })}`}>
        Обновление пакета
      </WorkbenchLink>
      <WorkbenchLink to={`?${pairSearch({ a: compareDemoIds.a, b: compareDemoIds.partial })}`}>
        Неполная проверка
      </WorkbenchLink>
      <WorkbenchLink
        to={`?${pairSearch({ a: compareDemoIds.b, b: compareDemoIds.reassessment }, undefined, true)}`}
      >
        Переоценка сборки
      </WorkbenchLink>
    </div>
  );
}

function HistoryAction({ history }: Pick<SelectionProps, 'history'>) {
  const { pending, hasNext, requestNextPage } = history;

  return (
    <GuardedButton aria-disabled={pending || !hasNext || undefined} variant="ghost" onClick={requestNextPage}>
      {pending ? 'Загружаем…' : !hasNext ? 'Все проверки загружены' : 'Загрузить ещё проверки'}
    </GuardedButton>
  );
}

function PairSelection({
  history,
  form,
  committed,
  pending,
  onRepeat,
}: SelectionProps & { onRepeat?: () => void }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (history.denied) {
      return;
    }

    history.reloadFailedPage?.();
    const outcome = form.submitSelection();

    if (outcome === 'incomplete') {
      const side = !form.selection.a ? 'a' : 'b';
      const firstEmpty = event.currentTarget.elements.namedItem(`${form.formId}-${side}`);

      if (firstEmpty instanceof HTMLElement) {
        firstEmpty.focus();
      }

      return;
    }

    if (outcome === 'repeat') {
      onRepeat?.();
    }
  }

  return (
    <ComparePairForm
      formId={form.formId}
      scans={history.scans}
      committed={committed}
      selection={form.selection}
      invalidA={form.invalidA}
      invalidB={form.invalidB}
      followup={form.followup}
      pending={pending}
      sameSelection={form.sameSelection}
      onSelect={form.select}
      onSubmit={submit}
      historyAction={history.showContinuation ? <HistoryAction history={history} /> : null}
    />
  );
}

export function ComparisonView({ demo, embedded, paths, feedback, children, note, ...selection }: Props) {
  const { history, form } = selection;
  const Heading = embedded ? 'h2' : 'h1';
  const { announcement, showLoading, unavailableMessage, previousAt } = feedback;
  const previous = previousAt ? new Date(previousAt) : null;

  return (
    <section className="workbench-v2 scan-compare" aria-labelledby="scan-compare-title">
      <header className="workbench-v2__heading">
        <Heading id="scan-compare-title">Сравнение проверок</Heading>
        {history.canList ? (
          <details className="scan-compare__help">
            <summary>Условия сравнения</summary>
            <p>Один репозиторий и платформа. Сборки определяются по digest.</p>
          </details>
        ) : null}
      </header>
      {demo ? <ComparisonExamples /> : null}
      {!demo && history.canList ? (
        <p>
          Для сравнения нужны два отчёта по Docker-образам. Проверки коммитов GitHub доступны в{' '}
          <WorkbenchLink to={paths.list}>общей истории</WorkbenchLink>.
        </p>
      ) : null}
      {history.showMissing ? (
        <p>
          {history.scans.length
            ? 'Доступен один отчёт по образу. Чтобы сравнить, нужна ещё одна проверка.'
            : 'Пока нет завершившихся проверок образов.'}{' '}
          <WorkbenchLink to={paths.create}>Запустить проверку образа</WorkbenchLink>
        </p>
      ) : null}
      {form.visible ? <PairSelection {...selection} onRepeat={feedback.retry} /> : null}
      {history.loadingFirstPage ? <p role="status">Загружаем историю…</p> : null}
      {history.showRetry ? (
        <GuardedButton
          className="justify-self-start"
          variant="secondary"
          aria-disabled={history.pending || undefined}
          onClick={history.reloadFailedPage}
        >
          Повторить загрузку истории
        </GuardedButton>
      ) : null}
      {!history.canList ? <Alert role="alert">История проверок недоступна.</Alert> : null}
      <p className="sr-only" role="status">
        {announcement}
      </p>
      {showLoading ? (
        <div className="scan-compare__columns" role="group" aria-busy="true" aria-label="Загрузка отчётов">
          <Skeleton className="scan-compare__skeleton" />
          <Skeleton className="scan-compare__skeleton" />
        </div>
      ) : null}
      {unavailableMessage !== null ? <Alert role="alert">{unavailableMessage}</Alert> : null}
      {previous ? (
        <p className="text-sm font-medium text-(--wb-muted)" role="status">
          Предыдущий результат ·{' '}
          <time dateTime={previous.toISOString()}>{previous.toLocaleTimeString('ru-RU')}</time>
        </p>
      ) : null}
      {children}
      {note}
    </section>
  );
}
