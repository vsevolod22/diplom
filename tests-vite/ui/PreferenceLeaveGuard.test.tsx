import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { PreferenceLeaveGuard } from '@/shared/ui/feedback/PreferenceLeaveGuard';
import { PreferenceSaveWarning } from '@/shared/ui/feedback/PreferenceSaveWarning';

afterEach(cleanup);

function Page() {
  const [failed, setFailed] = useState(true);

  return (
    <PreferenceLeaveGuard>
      <Link to="/">Главная</Link>
      {failed ? <PreferenceSaveWarning message="Не сохранено" onRetry={() => setFailed(false)} /> : null}
    </PreferenceLeaveGuard>
  );
}

function mount() {
  const router = createMemoryRouter([{ path: '*', element: <Page /> }], { initialEntries: ['/', '/scans'] });
  render(<RouterProvider router={router} />);

  return router;
}

function unloadBlocked() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);

  return event.defaultPrevented;
}

it('allows cancelling back, then proceeding to the original destination', async () => {
  const router = mount();
  await act(() => router.navigate(-1));
  expect(screen.getByRole('alertdialog')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Остаться' }));
  expect(router.state.location.pathname).toBe('/scans');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  await act(() => router.navigate(-1));
  fireEvent.click(screen.getByRole('button', { name: 'Уйти без сохранения' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  router.dispose();
});

it('returns focus to the initiating link when the user stays', async () => {
  const router = mount();
  const link = screen.getByRole('link');
  link.focus();
  fireEvent.click(link);
  fireEvent.click(screen.getByRole('button', { name: 'Остаться' }));
  await waitFor(() => expect(link).toHaveFocus());
  router.dispose();
});

it('stops prompting on both tab close and internal links after a successful retry', () => {
  const router = mount();
  expect(unloadBlocked()).toBe(true);
  fireEvent.click(screen.getByRole('link'));
  fireEvent.click(screen.getByRole('button', { name: 'Остаться' }));
  fireEvent.click(screen.getByRole('button', { name: 'Повторить сохранение' }));
  expect(unloadBlocked()).toBe(false);
  fireEvent.click(screen.getByRole('link'));
  expect(router.state.location.pathname).toBe('/');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  router.dispose();
});
