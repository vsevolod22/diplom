import { useEffect, useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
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
      },
      () => {
        if (active && !controller.signal.aborted && client.current()) setState({ status: 'unavailable' });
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
  function refresh() {
    if (pending || !client.current()) return;
    setState({ status: 'pending' });
    setAttempt((value) => value + 1);
  }

  return (
    <section
      id="account-ai-limits"
      className="demo-auth__panel demo-auth__budget"
      aria-labelledby="account-ai-limits-title"
      aria-busy={pending}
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
          aria-disabled={pending}
          onClick={refresh}
        >
          <RefreshCw size={14} aria-hidden="true" />
          Обновить лимиты
        </button>
      </div>
      {pending ? (
        <>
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
          <p className="sr-only" role="status">
            Загружаем лимиты…
          </p>
        </>
      ) : budget && segments ? (
        <>
          <div className="demo-auth__budget-overview">
            <p className="demo-auth__budget-amount">{approximateBudgetRub(budget.limitMicros)}</p>
            <span className="demo-auth__budget-label">лимит на всё время</span>
          </div>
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
          <dl className="demo-auth__budget-totals" aria-label="Использование ИИ">
            <div data-budget="remaining">
              <dt>Доступно</dt>
              <dd>{approximateBudgetRub(budget.remainingMicros)}</dd>
            </div>
            <div data-budget="used">
              <dt>Использовано</dt>
              <dd>{approximateBudgetRub(budget.usedMicros)}</dd>
            </div>
            <div data-budget="held">
              <dt>В резерве</dt>
              <dd>{approximateBudgetRub(budget.heldMicros)}</dd>
            </div>
          </dl>
          <div className="demo-auth__budget-footnote">
            <span>Оценка, не баланс</span>
            <details className="demo-auth__budget-details">
              <summary>Подробности лимита</summary>
              <dl aria-label="Точные оценки сервера в USD">
                <div>
                  <dt>Лимит</dt>
                  <dd>{formatBudgetUsd(budget.limitMicros)}</dd>
                </div>
                <div>
                  <dt>Использовано</dt>
                  <dd>{formatBudgetUsd(budget.usedMicros)}</dd>
                </div>
                <div>
                  <dt>В резерве</dt>
                  <dd>{formatBudgetUsd(budget.heldMicros)}</dd>
                </div>
                <div>
                  <dt>Доступно</dt>
                  <dd>{formatBudgetUsd(budget.remainingMicros)}</dd>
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
    </section>
  );
}
