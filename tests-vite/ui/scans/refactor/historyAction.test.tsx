import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, type FormEvent } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { HistoryAction } from '@/features/scan-history';

afterEach(cleanup);

it.each(['keyboard', 'pointer'] as const)(
  'keeps the focused button and ref through blocked states, then reactivates via %s without submitting',
  async (activation) => {
    const user = userEvent.setup();
    const ref = createRef<HTMLButtonElement>();
    const onActivate = vi.fn();
    const onSubmit = vi.fn((event: FormEvent<HTMLFormElement>) => event.preventDefault());
    const view = (pending: boolean, unavailable = false) => (
      <form onSubmit={onSubmit}>
        <HistoryAction ref={ref} pending={pending} unavailable={unavailable} onActivate={onActivate}>
          Показать ещё
        </HistoryAction>
      </form>
    );
    const getAction = () => screen.getByRole('button', { name: 'Показать ещё' });
    const { rerender } = render(view(false));
    const action = getAction();

    await user.tab();
    expect(action).toHaveFocus();
    expect(ref.current).toBe(action);

    for (const { reason, pending, unavailable } of [
      { reason: 'pending only', pending: true, unavailable: false },
      { reason: 'both blockers', pending: true, unavailable: true },
      { reason: 'still unavailable after pending clears', pending: false, unavailable: true },
    ]) {
      rerender(view(pending, unavailable));

      expect(getAction()).toBe(action);
      expect(ref.current).toBe(action);
      expect(action).toHaveFocus();
      expect(action, reason).toHaveAttribute('aria-disabled', 'true');
      expect(action).not.toHaveAttribute('disabled');

      await user.keyboard('{Enter}');
      expect(onActivate, `Enter: ${reason}`).not.toHaveBeenCalled();
      fireEvent.click(action);
      expect(onActivate, `Click: ${reason}`).not.toHaveBeenCalled();
      expect(onSubmit).not.toHaveBeenCalled();
    }

    rerender(view(false, false));
    expect(getAction()).toBe(action);
    expect(ref.current).toBe(action);
    expect(action).toHaveFocus();
    expect(action).not.toHaveAttribute('aria-disabled', 'true');

    if (activation === 'keyboard') {
      await user.keyboard('{Enter}');
    } else {
      await user.click(action);
    }
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  },
);

it('keeps the default secondary variant and composes a custom class with the ghost variant', () => {
  const onActivate = vi.fn();
  const { rerender } = render(
    <HistoryAction pending={false} onActivate={onActivate}>Обновить список</HistoryAction>,
  );
  const getAction = () => screen.getByRole('button', { name: 'Обновить список' });
  expect(getAction()).toHaveClass('scan-button', 'scan-button--secondary');

  rerender(
    <HistoryAction pending={false} onActivate={onActivate} variant="ghost" className="history-refresh">
      Обновить список
    </HistoryAction>,
  );
  expect(getAction()).toHaveClass('scan-button', 'scan-button--ghost', 'history-refresh');
  expect(getAction()).not.toHaveClass('scan-button--secondary');
});
