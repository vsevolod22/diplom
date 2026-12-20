import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useClickGuard } from './useClickGuard';

afterEach(cleanup);

function Actions({ action, submit }: { action: string; submit: () => void }) {
  const guard = useClickGuard();

  return (
    <div onClickCapture={guard}>
      <button data-click-key={action} onClick={submit}>
        <span>{action}</span>
      </button>
      <a href="#other" onClick={submit}>
        Other
      </a>
    </div>
  );
}

const pointer = { detail: 1, clientX: 50, clientY: 40 };

it('blocks an action substituted under the pointer even if the browser resets the click count', () => {
  const submit = vi.fn();
  const { rerender } = render(<Actions action="Load" submit={submit} />);
  fireEvent.click(screen.getByText('Load'), pointer);
  rerender(<Actions action="Send" submit={submit} />);
  expect(fireEvent.click(screen.getByText('Send'), pointer)).toBe(false);
  expect(fireEvent.click(screen.getByText('Other'), { ...pointer, detail: 2 })).toBe(false);
  expect(submit).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText('Send'), { ...pointer, clientX: 90 });
  expect(submit).toHaveBeenCalledTimes(2);
});

it('allows repeating an unchanged action, keyboard activation and modified clicks', () => {
  const submit = vi.fn();
  render(<Actions action="Load" submit={submit} />);
  fireEvent.click(screen.getByText('Load'), pointer);
  fireEvent.click(screen.getByText('Load'), { ...pointer, detail: 2 });
  fireEvent.click(screen.getByText('Other'), { ...pointer, ctrlKey: true });
  fireEvent.click(screen.getByText('Load'), pointer);
  fireEvent.click(screen.getByText('Other'), { ...pointer, detail: 0 });
  expect(submit).toHaveBeenCalledTimes(5);
});
