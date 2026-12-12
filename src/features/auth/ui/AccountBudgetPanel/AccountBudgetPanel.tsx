import { useEffect, useState } from 'react';
import { LoaderCircle, RefreshCw, Sparkles } from 'lucide-react';
import type { scanSession } from '@/shared/api/auth/scanSession';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { Skeleton } from '@/shared/ui/loading/Skeleton';
import {
  approximateBudgetRub,
  budgetSegments,
  createAccountBudgetClient,
  currentAccountBudget,
  formatBudgetUsd,
  type AccountBudget,
} from '../../accountBudget';

type ReadState = { status: 'pending' | 'unavailable' } | { status: 'ready'; budget: AccountBudget };

export function AccountBudgetPanel({ subject }: { subject: string }) {
  const session = useScanSession();
  if (session.subject !== subject) return null;
  return <AccountBudgetScope key={JSON.stringify(session)} session={session} />;
}

function AccountBudgetScope({ session }: { session: ReturnType<typeof scanSession> }) {
  const [client] = useState(() => createAccountBudgetClient(session));
  const { subject, generation } = session;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<ReadState>({ status: 'pending' });
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void client.get(controller.signal).then(
      (snapshot) => {
        if (!active || controller.signal.aborted || !client.current()) return;
        const usage = currentAccountBudget(snapshot, subject ?? '', { subject, generation });
        setState(
          usage?.available ? { status: 'ready', budget: usage.lifetimeBudget } : { status: 'unavailable' },
        );
        setRefreshing(false);
      },
      () => {
        if (active && !controller.signal.aborted && client.current()) {
          setState({ status: 'unavailable' });
          setRefreshing(false);
        }
      },
    );
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, client, subject, generation]);

  const pending = state.status === 'pending';
  const budget = state.status === 'ready' && client.current() ? state.budget : null;
  const segments = budget ? budgetSegments(budget) : null;
  // A manual refresh masks the known figures but keeps the card in place; only the first read
  // gets the full skeleton. Guarding on `busy` keeps duplicate clicks from starting reads.
  const busy = pending || refreshing;
  const masked = refreshing && budget !== null && segments !== null;
  function refresh() {
    if (busy || !client.current()) return;
    setRefreshing(true);
    setAttempt((value) => value + 1);
  }

  return (
    <section
      id="account-ai-limits"
      className="demo-auth__panel demo-auth__budget"
      aria-labelledby="account-ai-limits-title"
      aria-busy={busy}
    >
      <div className="demo-auth__budget-heading">
        <div className="demo-auth__section-heading">
          <span className="demo-auth__section-icon" aria-hidden="true">
            <Sparkles size={21} />
          </span>
          <h2 id="account-ai-limits-title">Лимиты ИИ</h2>
        </div>
        <button
          type="button"
          className="demo-auth__text-link demo-auth__budget-refresh"
          aria-disabled={busy}
          aria-busy={refreshing || undefined}
          onClick={refresh}
        >
          {refreshing ? (
            <LoaderCircle size={14} className="demo-auth__budget-refresh-spinner" aria-hidden="true" />
          ) : (
            <RefreshCw size={14} aria-hidden="true" />
          )}
          Обновить лимиты
        </button>
      </div>
      {pending ? (
        <div className="demo-auth__budget-skeleton" aria-hidden="true">
          <div className="demo-auth__budget-skeleton-head">
            <Skeleton className="demo-auth__budget-skeleton-value" />
            <Skeleton className="demo-auth__budget-skeleton-label" />
          </div>
          <Skeleton className="demo-auth__budget-skeleton-bar" />
          <div className="demo-auth__budget-skeleton-totals">
            <Skeleton className="demo-auth__budget-skeleton-cell" />
            <Skeleton className="demo-auth__budget-skeleton-cell" />
            <Skeleton className="demo-auth__budget-skeleton-cell" />
          </div>
          <Skeleton className="demo-auth__budget-skeleton-footnote" />
        </div>
      ) : budget && segments ? (
        <>
          <div className="demo-auth__budget-overview">
            <p
              className={
                masked ? 'demo-auth__budget-amount demo-auth__budget-mask-amount' : 'demo-auth__budget-amount'
              }
            >
              {masked ? '\u00a0' : approximateBudgetRub(budget.limitMicros)}
            </p>
            <span className="demo-auth__budget-label">лимит на всё время</span>
          </div>
          {masked ? (
            <div className="demo-auth__budget-progress demo-auth__budget-progress--masked" aria-hidden="true">
              <Skeleton className="demo-auth__budget-mask demo-auth__budget-mask-bar" />
            </div>
          ) : (
            <div
              className="demo-auth__budget-progress"
              role="progressbar"
              aria-label="Остаток лимита ИИ"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={segments.remaining}
              aria-valuetext={`${approximateBudgetRub(budget.remainingMicros)} из ${approximateBudgetRub(budget.limitMicros)}`}
            >
              <span className="demo-auth__budget-segment--used" style={{ width: `${segments.used}%` }} />
              <span className="demo-auth__budget-segment--held" style={{ width: `${segments.held}%` }} />
              <span
                className="demo-auth__budget-segment--remaining"
                style={{ width: `${segments.remaining}%` }}
              />
            </div>
          )}
          <dl
            className="demo-auth__budget-totals"
            aria-label="Использование ИИ"
            aria-hidden={masked || undefined}
          >
            <div data-budget="remaining">
              <dt>Доступно</dt>
              <dd className={masked ? 'demo-auth__budget-mask-value' : undefined}>
                {masked ? '\u00a0' : approximateBudgetRub(budget.remainingMicros)}
              </dd>
            </div>
            <div data-budget="used">
              <dt>Использовано</dt>
              <dd className={masked ? 'demo-auth__budget-mask-value' : undefined}>
                {masked ? '\u00a0' : approximateBudgetRub(budget.usedMicros)}
              </dd>
            </div>
            <div data-budget="held">
              <dt>В резерве</dt>
              <dd className={masked ? 'demo-auth__budget-mask-value' : undefined}>
                {masked ? '\u00a0' : approximateBudgetRub(budget.heldMicros)}
              </dd>
            </div>
          </dl>
          <div className="demo-auth__budget-footnote">
            <span>Оценка, не баланс</span>
            <details className="demo-auth__budget-details">
              <summary>Подробности лимита</summary>
              <dl aria-label="Точные оценки сервера в USD" aria-hidden={masked || undefined}>
                <div>
                  <dt>Лимит</dt>
                  <dd className={masked ? 'demo-auth__budget-mask-detail' : undefined}>
                    {masked ? '\u00a0' : formatBudgetUsd(budget.limitMicros)}
                  </dd>
                </div>
                <div>
                  <dt>Использовано</dt>
                  <dd className={masked ? 'demo-auth__budget-mask-detail' : undefined}>
                    {masked ? '\u00a0' : formatBudgetUsd(budget.usedMicros)}
                  </dd>
                </div>
                <div>
                  <dt>В резерве</dt>
                  <dd className={masked ? 'demo-auth__budget-mask-detail' : undefined}>
                    {masked ? '\u00a0' : formatBudgetUsd(budget.heldMicros)}
                  </dd>
                </div>
                <div>
                  <dt>Доступно</dt>
                  <dd className={masked ? 'demo-auth__budget-mask-detail' : undefined}>
                    {masked ? '\u00a0' : formatBudgetUsd(budget.remainingMicros)}
                  </dd>
                </div>
              </dl>
              <p>Для оценки $1 = 150 ₽. Это условный курс, не счёт провайдера.</p>
              <p>
                Резерв уже вычтен из остатка: это ожидающие запросы и неподтверждённый расход. Лимит не
                сбрасывается с началом нового дня или при смене провайдера. Остаток не гарантирует доступ к
                следующему запросу.
              </p>
            </details>
          </div>
        </>
      ) : (
        <p className="demo-auth__budget-unknown" role="status">
          Лимиты временно недоступны.
        </p>
      )}
      {busy ? (
        <p className="sr-only" role="status">
          Загружаем лимиты…
        </p>
      ) : null}
    </section>
  );
}
