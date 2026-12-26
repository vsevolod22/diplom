import type { MouseEventHandler, RefCallback } from 'react';
import { CheckCircle2, Sparkles } from 'lucide-react';
import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
import { retryReportPreferences } from '@/shared/api/preferences/reportPreferences';
import { Button } from '@/shared/ui/actions/Button';
import type { SummaryPostFailure, SummaryPresentation } from '../../model/summaryPresentation';
import type { useSummaryNavigation } from '../../model/useSummaryNavigation';
import type { useSummarySourceCheck } from '../../model/useSummarySourceCheck';
import { PaidSummaryTerms } from '../PaidProviderDisclosure/PaidProviderDisclosure';
import { SummaryConsent } from '../SummaryConsent/SummaryConsent';
import { SummaryDiagnostics } from '../SummaryDiagnostics/SummaryDiagnostics';
import { SummaryProgress, type SummaryPhase } from '../SummaryProgress/SummaryProgress';
import {
  buildSummaryParagraphs,
  SummaryContents,
  SummaryExplanation,
  SummaryResultContext,
} from '../SummaryResult/SummaryResult';
import { SummarySourceCheck } from '../SummarySourceCheck/SummarySourceCheck';

type Actions = {
  current: () => boolean;
  refresh: (intent?: 'explicit') => Promise<void>;
  enableAutomation: MouseEventHandler<HTMLButtonElement>;
  cancel: () => void;
};

type Props = {
  view: SummaryPresentation;
  phase: SummaryPhase;
  postFailure: SummaryPostFailure | null;
  navigation: ReturnType<typeof useSummaryNavigation>;
  verification: ReturnType<typeof useSummarySourceCheck>;
  visible: boolean;
  onNavigateSource?: ReportSourceNavigate;
  actions: Actions;
};

function renderFailureActions(
  view: SummaryPresentation,
  { current, refresh }: Actions,
  trackAction: RefCallback<HTMLButtonElement>,
) {
  if (view.savedCheckOnly) {
    return view.canCheckSaved ? (
      <div className="scan-summary-panel__actions">
        <Button
          ref={trackAction}
          variant="secondary"
          type="button"
          disabled={!current()}
          onClick={() => void refresh()}
        >
          Проверить сохранённый разбор
        </Button>
      </div>
    ) : null;
  }

  if (view.quotaBlocked && current()) {
    return (
      <>
        <p>
          <a href="/account#account-ai-limits">Лимиты ИИ — в аккаунте</a>
        </p>
        <Button ref={trackAction} type="button" disabled={!current()} onClick={() => void refresh()}>
          Проверить доступность разбора
        </Button>
      </>
    );
  }

  if (!view.retry) {
    return null;
  }

  return (
    <div className="scan-summary-panel__actions">
      {view.retry === 'generation' ? (
        <>
          <p id="scan-summary-retry-help" className="sr-only">
            Если сохранённого разбора нет, действие может отправить новый запрос.
          </p>
          <Button
            ref={trackAction}
            type="button"
            disabled={!current()}
            aria-describedby={
              view.paidDisclosure
                ? 'scan-summary-retry-help scan-summary-provider-terms'
                : 'scan-summary-retry-help'
            }
            onClick={() => void refresh('explicit')}
          >
            Создать ИИ-разбор
          </Button>
        </>
      ) : (
        <Button ref={trackAction} type="button" disabled={!current()} onClick={() => void refresh()}>
          {view.canCheckSaved ? 'Проверить сохранённый разбор' : 'Проверить доступность разбора'}
        </Button>
      )}
    </div>
  );
}

export function SummaryPanelView({
  view,
  phase,
  postFailure,
  navigation,
  verification,
  visible,
  onNavigateSource,
  actions,
}: Props) {
  const { pending, result, paidDisclosure, capacityFailure } = view;
  const { heading, panel, contentsLabelId, jumpToSection, explanationToggle, trackAction, trackSavedCheck } =
    navigation;
  const { current, refresh, enableAutomation, cancel } = actions;
  const paragraphs = result ? buildSummaryParagraphs(result.reply.hypotheses, result.sources) : [];
  const navigateResultSource: ReportSourceNavigate | undefined = onNavigateSource
    ? (category) => current() && !pending && onNavigateSource(category)
    : undefined;

  return (
    <section
      ref={panel}
      className="scan-a1__ai scan-summary-panel"
      data-state={view.state}
      aria-labelledby="scan-a1-ai"
      aria-busy={pending}
    >
      <header className="scan-summary-panel__header">
        <div className="scan-summary-panel__identity">
          <Sparkles className="scan-summary-panel__mark" size={20} aria-hidden="true" />
          <h3 ref={heading} id="scan-a1-ai" tabIndex={-1}>
            Объяснение ИИ
          </h3>
          {result ? (
            <div className="scan-summary-ready" role="status">
              <CheckCircle2 size={16} aria-hidden="true" /> ИИ-разбор готов
            </div>
          ) : null}
        </div>
      </header>
      {view.showPreferencesRetry ? (
        <div className="scan-summary-panel__actions">
          <Button ref={trackSavedCheck} type="button" variant="secondary" onClick={retryReportPreferences}>
            Загрузить настройки
          </Button>
        </div>
      ) : null}
      {view.showDisabledHint ? (
        <p>
          Авторазбор выключен. Для будущих отчётов его можно включить в{' '}
          <a href="/account#report-preferences-summary">настройках отчётов</a>.
        </p>
      ) : null}
      {result ? (
        <SummaryContents
          labelId={contentsLabelId}
          entries={paragraphs.map(({ id, number, sources }) => ({
            id,
            number,
            hasSources: sources.length > 0,
          }))}
          onJump={jumpToSection}
        />
      ) : null}
      <p>
        ИИ-разбор составляет сводку по отчёту. Для уточнений откройте «Задать вопрос» рядом с разделами
        отчёта.
      </p>
      {paidDisclosure && !view.lookup && !capacityFailure ? (
        <PaidSummaryTerms disclosure={paidDisclosure} showConsent={view.showConsent} />
      ) : null}

      {view.showEmpty ? (
        <div className="scan-summary-panel__empty">
          {view.missingResult ? <p role="status">Сохранённого ИИ-разбора пока нет.</p> : null}
          {view.authorized ? (
            <div className="scan-summary-panel__actions">
              <Button
                ref={trackAction}
                type="button"
                disabled={!current() || !view.enabled}
                aria-describedby={paidDisclosure ? 'scan-summary-provider-terms' : undefined}
                onClick={() => void refresh('explicit')}
              >
                Создать ИИ-разбор
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {view.showConsent && !pending ? (
        <SummaryConsent
          freeDisclosure={view.freeDisclosure}
          paidProvider={paidDisclosure?.provider}
          showLimits={!view.quotaBlocked}
          disabled={!view.optInAvailable || pending || !current()}
          onEnableAutomation={enableAutomation}
        />
      ) : null}
      {pending ? (
        <div className="scan-summary-panel__pending">
          <SummaryProgress phase={phase} lookup={view.lookup} />
          <Button ref={trackAction} variant="secondary" type="button" onClick={cancel}>
            {view.lookup ? 'Отменить поиск' : 'Отменить ожидание'}
          </Button>
        </div>
      ) : null}

      {view.showFailure ? (
        <div className="scan-summary-panel__failure" data-capacity={!!capacityFailure || undefined}>
          {view.notice ? <p role="status">{view.notice}</p> : null}
          {renderFailureActions(view, actions, trackAction)}
        </div>
      ) : null}

      {(postFailure || capacityFailure) && !pending && !result && current() ? (
        <SummaryDiagnostics postFailure={postFailure?.diagnostic ?? null} capacityError={capacityFailure} />
      ) : null}

      {result ? (
        <div className="scan-summary-panel__result" aria-label="ИИ-разбор отчёта">
          <SummaryResultContext
            contextSelection={result.reply.contextSelection}
            navigationDisabled={pending}
            onNavigate={navigateResultSource}
          />
          <SummaryExplanation
            paragraphs={paragraphs}
            toggleRef={explanationToggle}
            onToggle={(event) => {
              if (event.currentTarget.open) {
                return;
              }

              delete event.currentTarget.dataset.contentsJump;

              if (verification.active) {
                verification.close();
              }
            }}
            navigationDisabled={pending}
            onNavigate={navigateResultSource}
            renderSourceCheck={(number, source) =>
              result.kind === 'saved' && !pending && result.citedCves.has(source.findingId) ? (
                <SummarySourceCheck
                  source={source}
                  paragraph={number}
                  verification={verification}
                  buttonRef={trackSavedCheck}
                  visible={visible}
                />
              ) : null
            }
          />
        </div>
      ) : null}
    </section>
  );
}
