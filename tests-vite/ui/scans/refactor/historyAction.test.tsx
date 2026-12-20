import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, type FormEvent } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';

afterEach(cleanup);

it.each(['keyboard', 'pointer'] as const)(
  'keeps the focused button and ref through blocked states, then reactivates via %s without submitting',
  async (activation) => {
    const user = userEvent.setup();
    const ref = createRef<HTMLButtonElement>();
    const onClick = vi.fn();
    const onSubmit = vi.fn((event: FormEvent<HTMLFormElement>) => event.preventDefault());
    const view = (pending: boolean, unavailable = false) => (
      <form onSubmit={onSubmit}>
        <GuardedButton ref={ref} aria-disabled={pending || unavailable || undefined} onClick={onClick}>
          Показать ещё
        </GuardedButton>
      </form>
    );
    const getAction = () => screen.getByRole('button', { name: 'Показать ещё' });
    const { rerender } = render(view(false));
    const action = getAction();
    expect(action).toHaveAttribute('type', 'button');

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
      expect(onClick, `Enter: ${reason}`).not.toHaveBeenCalled();
      fireEvent.click(action);
      expect(onClick, `Click: ${reason}`).not.toHaveBeenCalled();
      expect(onSubmit).not.toHaveBeenCalled();
    }

    rerender(view(false, false));
    expect(getAction()).toBe(action);
    expect(ref.current).toBe(action);
    expect(action).toHaveFocus();
    expect(action).not.toHaveAttribute('aria-disabled');

    if (activation === 'keyboard') {
      await user.keyboard('{Enter}');
    } else {
      await user.click(action);
    }

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  },
);

it('keeps the default secondary variant and composes a custom class with the ghost variant', () => {
  const onClick = vi.fn();
  const { rerender } = render(<GuardedButton onClick={onClick}>Обновить список</GuardedButton>);
  const getAction = () => screen.getByRole('button', { name: 'Обновить список' });
  expect(getAction()).toHaveClass('scan-button', 'scan-button--secondary');

  rerender(
    <GuardedButton onClick={onClick} variant="ghost" className="history-refresh">
      Обновить список
    </GuardedButton>,
  );
  expect(getAction()).toHaveClass('scan-button', 'scan-button--ghost', 'history-refresh');
  expect(getAction()).not.toHaveClass('scan-button--secondary');
});

it('stays in the tab order while blocked and preserves an explicit aria-disabled=false', async () => {
  const user = userEvent.setup();
  const onClick = vi.fn();
  const view = (ariaDisabled: 'true' | false) => (
    <>
      <GuardedButton name="retry" aria-disabled={ariaDisabled} onClick={onClick}>
        Повторить
      </GuardedButton>
      <button type="button">Дальше</button>
    </>
  );
  const { rerender } = render(view('true'));
  const action = screen.getByRole('button', { name: 'Повторить' });
  expect(action).toHaveAttribute('name', 'retry');
  expect(action).toHaveAttribute('aria-disabled', 'true');

  await user.tab();
  expect(action).toHaveFocus();
  await user.keyboard(' ');
  expect(onClick).not.toHaveBeenCalled();
  await user.tab();
  expect(screen.getByRole('button', { name: 'Дальше' })).toHaveFocus();

  rerender(view(false));
  expect(action).toHaveAttribute('aria-disabled', 'false');
  await user.tab({ shift: true });
  expect(action).toHaveFocus();
  await user.keyboard(' ');
  expect(onClick).toHaveBeenCalledTimes(1);
});
