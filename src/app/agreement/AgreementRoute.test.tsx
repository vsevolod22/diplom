import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { AgreementRoute } from './AgreementRoute';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';

const agreementHeading = () => screen.getByRole('heading', { name: 'Пользовательское соглашение' });

function Home() {
  return <h1>Главная</h1>;
}

function Login() {
  const location = useLocation();

  return (
    <>
      <h1>Вход {JSON.stringify(location.state)}</h1>
      <output aria-label="Адрес входа">{`${location.pathname}${location.search}${location.hash}`}</output>
    </>
  );
}

function mount(entry: string | { pathname: string; state?: unknown }) {
  return render(
    <MemoryRouter
      initialEntries={
        typeof entry === 'string' ? [entry] : [{ pathname: entry.pathname, state: entry.state }]
      }
    >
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

it.each(['scans', 'translation', 'chat'])('focuses the %s section requested by hash', (section) => {
  mount(`/agreement#${section}`);
  const target = document.getElementById(section);
  expect(target).toBeVisible();
  expect(target).toHaveFocus();
});

it('focuses the title for an unknown agreement hash', () => {
  mount('/agreement#unknown');
  expect(agreementHeading()).toHaveFocus();
});

it('returns directly to the account after opening the full document from chat conditions', async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={['/account']}>
      <Routes>
        <Route path="/account" element={<AgreementLink hash="chat" label="Условия чата" />} />
        <Route
          path="/agreement"
          element={
            <>
              <AgreementRoute />
              <AgreementLink />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  await user.click(screen.getByText('Условия чата'));
  expect(document.getElementById('chat')).toHaveFocus();
  await user.click(screen.getByText('Полные правила сервиса'));
  expect(agreementHeading()).toHaveFocus();
  await user.click(screen.getByText('Вернуться'));
  expect(screen.getByText('Условия чата')).toBeVisible();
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

it('preserves a safe return target hash and state', async () => {
  const user = userEvent.setup();
  mount({
    pathname: '/agreement',
    state: { returnTo: '/login?next=scans#history', returnState: { returnTo: '/scans/new' } },
  });
  const back = screen.getByRole('link', { name: 'Вернуться' });
  expect(back).toHaveAttribute('href', '/login?next=scans#history');
  await user.click(back);
  expect(screen.getByLabelText('Адрес входа')).toHaveTextContent('/login?next=scans#history');
  expect(screen.getByRole('heading', { name: /^Вход/ })).toHaveTextContent('/scans/new');
});

it('centralizes scan, summary, translation and chat conditions in the agreement', () => {
  mount('/agreement');
  const section = (id: string) => document.getElementById(id) as HTMLElement;
  const scans = section('scans');
  expect(scans).toHaveTextContent('кнопка «Запустить проверку» подтверждает выбор образа');
  expect(scans).toHaveTextContent('проверка доступности образа не запускает сканирование');
  expect(scans).toHaveTextContent('Подсказки поиска Docker Hub могут быть неполными и неточными');
  expect(scans).toHaveTextContent('Отчёт может быть неполным');
  expect(scans).toHaveTextContent('Отсутствие находок не гарантирует безопасность');

  const summary = section('summary');
  expect(summary).toHaveTextContent('Передаются очищенные находки');
  expect(summary).toHaveTextContent('OpenRouter');
  expect(summary).toHaveTextContent('OpenAI');
  expect(summary).toHaveTextContent('ModuleAPI');
  expect(summary).toHaveTextContent('content / invalid_json');
  expect(summary).toHaveTextContent('до двух запросов к ModuleAPI');
  expect(summary).toHaveTextContent('После ошибки или отмены браузер не повторяет POST автоматически');

  const translation = section('translation');
  expect(translation).toHaveTextContent('исходный заголовок и описание выбранного источника уязвимости');
  expect(translation).toHaveTextContent('OpenRouter');
  expect(translation).toHaveTextContent('Atlas Cloud');
  expect(translation).toHaveTextContent('не Zero Data Retention (ZDR)');
  expect(translation).toHaveTextContent('Это не согласие на OpenAI или ModuleAPI');

  const chat = section('chat');
  expect(chat).toHaveTextContent('Чат Docker и GitHub');
  expect(chat).toHaveTextContent('одна версия согласия на чат');
  expect(chat).toHaveTextContent('Docker или GitHub');
  expect(chat).toHaveTextContent('OpenRouter');
  expect(chat).toHaveTextContent('OpenAI');
  expect(chat).toHaveTextContent('ModuleAPI');
  expect(chat).toHaveTextContent('без автоматического срока удаления');
  expect(chat).toHaveTextContent('Лимиты ИИ');
  expect(chat).toHaveTextContent('Резерв уже вычтен из остатка');
});

it.each([
  'https://other.example/login',
  '//other.example/login',
  '/\\other.example/login',
  '/nested/../Agre%65ment/?section=chat',
  '/agreement#chat',
])('falls back to home for an unsafe return target %s', (returnTo) => {
  mount({ pathname: '/agreement', state: { returnTo, returnState: { private: true } } });
  expect(screen.getByRole('link', { name: 'Вернуться' })).toHaveAttribute('href', '/');
});
