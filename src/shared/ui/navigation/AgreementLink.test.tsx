import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { AgreementRoute } from '@/app/agreement/AgreementRoute';
import { AgreementLink } from './AgreementLink';

function Screen({ label }: { label: string }) {
  const location = useLocation();

  return <output aria-label={label}>{`${location.pathname}${location.search}${location.hash}`}</output>;
}

function mount(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/login"
          element={
            <>
              <AgreementLink hash="chat" label="Чат" />
              <Screen label="Вход" />
            </>
          }
        />
        <Route path="/agreement" element={<AgreementRoute />} />
        <Route path="*" element={<Screen label="Другой" />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

it.each([
  ['scans', 'Проверки'],
  ['translation', 'Перевод'],
  ['chat', 'Чат'],
] as const)('links to the %s section hash', (hash, label) => {
  render(
    <MemoryRouter>
      <AgreementLink hash={hash} label={label} />
    </MemoryRouter>,
  );
  expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', `/agreement#${hash}`);
});

it('returns to the linking page hash and state from a section link', async () => {
  const user = userEvent.setup();
  mount('/login?next=scans#history');
  await user.click(screen.getByRole('link', { name: 'Чат' }));
  expect(screen.getByRole('heading', { name: 'Пользовательское соглашение' })).toBeVisible();
  expect(document.getElementById('chat')).toHaveFocus();
  const back = screen.getByRole('link', { name: 'Вернуться' });
  expect(back).toHaveAttribute('href', '/login?next=scans#history');
  await user.click(back);
  expect(screen.getByLabelText('Вход')).toHaveTextContent('/login?next=scans#history');
});
