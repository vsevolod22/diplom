import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { AgreementRoute } from './AgreementRoute';

const agreementHeading = () => screen.getByRole('heading', { name: 'Пользовательское соглашение' });

function Home() {
  return <h1>Главная</h1>;
}

function Login() {
  const location = useLocation();
  return <h1>Вход {JSON.stringify(location.state)}</h1>;
}

function mount(entry: string | { pathname: string; state?: unknown }) {
  return render(
    <MemoryRouter initialEntries={typeof entry === 'string' ? [entry] : [{ pathname: entry.pathname, state: entry.state }]}>
      <Routes>
        <Route path="/agreement" element={<AgreementRoute />} />
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

it('shows the terms as a normal page without an acceptance gate', () => {
  mount('/agreement');
  expect(agreementHeading()).toBeVisible();
  expect(screen.getByRole('link', { name: 'Вернуться' })).toHaveAttribute('href', '/');
  expect(screen.queryByRole('button', { name: /Принять/ })).not.toBeInTheDocument();
});

it('returns to the linking auth screen and preserves its state', async () => {
  const user = userEvent.setup();
  mount({ pathname: '/agreement', state: { returnTo: '/login', returnState: { returnTo: '/scans/new' } } });
  const back = screen.getByRole('link', { name: 'Вернуться' });
  expect(back).toHaveAttribute('href', '/login');
  await user.click(back);
  expect(screen.getByRole('heading', { name: /^Вход/ })).toHaveTextContent('returnTo');
  expect(screen.getByRole('heading', { name: /^Вход/ })).toHaveTextContent('/scans/new');
});

it.each([
  'https://other.example/login',
  '//other.example/login',
  '/\\other.example/login',
  '/nested/../Agre%65ment/?section=chat',
])('falls back to home for an unsafe return target %s', (returnTo) => {
  mount({ pathname: '/agreement', state: { returnTo, returnState: { private: true } } });
  expect(screen.getByRole('link', { name: 'Вернуться' })).toHaveAttribute('href', '/');
});
