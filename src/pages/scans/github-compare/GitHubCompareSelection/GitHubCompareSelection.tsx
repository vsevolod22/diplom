import type { ReactNode } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { Button } from '@/shared/ui/actions/Button';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { GitHubComparisonResults } from '../GitHubComparisonResults/GitHubComparisonResults';
import { reportSides } from '../reportOptions';
import { useReportPair, type SelectionProps } from '../useReportPair';

export function GitHubCompareSelection({ children, ...props }: SelectionProps & { children: ReactNode }) {
  const {
    pair,
    selection,
    choices,
    filter,
    setFilter,
    choose,
    swap,
    submit,
    submitButton,
    pending,
    ready,
    error,
    resultHeading,
  } = useReportPair(props);
  const { choiceError, choiceMessage, missingSide, incomplete } = pair;

  return (
    <>
      <form
        className="github-scans__panel github-compare__form"
        aria-labelledby="github-compare-selection"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h2 id="github-compare-selection" tabIndex={-1}>
          Сохранённые отчёты
        </h2>
        {choices.showSearch ? (
          <label className="github-compare__search">
            Поиск по загруженным отчётам
            <input
              type="search"
              placeholder="SHA, репозиторий или дата"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                }
              }}
            />
          </label>
        ) : null}
        {choices.noMatches ? <p>Нет совпадений в загруженных отчётах.</p> : null}
        {children}
        <div className="github-compare__columns github-compare__pair">
          {reportSides.map(({ side, label }) => {
            const { value, options, selectedLabel, sharedSha, title } = choices.choiceFor(side, pair[side]);
            const id = `github-compare-${side}`;
            const showHint = missingSide === side;

            return (
              <div className="github-compare__choice" key={side}>
                <label htmlFor={id}>{label}</label>
                <ScanSelect
                  id={id}
                  value={value}
                  selectedLabel={selectedLabel}
                  className={sharedSha ? 'github-compare__shared-sha' : undefined}
                  title={title}
                  aria-required="true"
                  aria-invalid={choiceError ? true : undefined}
                  aria-describedby={
                    choiceMessage && (!missingSide || showHint) ? 'github-compare-choice-error' : undefined
                  }
                  disabled={options.length === 1}
                  options={options}
                  onValueChange={(next) => choose(side, next)}
                />
                {showHint ? (
                  <p id="github-compare-choice-error" role="status">
                    {choiceMessage}
                  </p>
                ) : null}
              </div>
            );
          })}
          <Button
            type="button"
            className="github-compare__swap"
            variant="secondary"
            aria-label="Поменять местами"
            title="Поменять местами"
            disabled={incomplete || selection.baseline === selection.candidate}
            onClick={swap}
          >
            <ArrowRightLeft size={18} aria-hidden="true" />
          </Button>
        </div>
        {choiceMessage && !missingSide ? (
          <p id="github-compare-choice-error" role="status">
            {choiceMessage}
          </p>
        ) : null}
        <div className="github-compare__actions">
          <Button
            ref={submitButton}
            type="submit"
            disabled={incomplete || Boolean(choiceError)}
            aria-disabled={pending || undefined}
            aria-describedby={choiceMessage ? 'github-compare-choice-error' : undefined}
          >
            {pending ? 'Загружаем отчёты…' : 'Сравнить'}
          </Button>
        </div>
        <span className="sr-only" role="status">
          {pending ? 'Загружаем отчёты…' : ready && !error ? 'Сравнение готово.' : ''}
        </span>
      </form>
      {ready ? <GitHubComparisonResults {...ready} headingRef={resultHeading} /> : null}
    </>
  );
}
