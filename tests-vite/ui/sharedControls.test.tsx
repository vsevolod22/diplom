import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, type FormEvent } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { ButtonLink } from '@/shared/ui/actions/ButtonLink';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { NewPasswordField } from '@/shared/ui/fields/NewPasswordField';
import { Button } from '@/shared/ui/actions/Button';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';

afterEach(cleanup);

it('keeps form submission and navigation as different native actions with the same account appearance', async () => {
  const submit = vi.fn((event: FormEvent<HTMLFormElement>) => event.preventDefault());
  const buttonRef = createRef<HTMLButtonElement>();
  const linkRef = createRef<HTMLAnchorElement>();
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <form onSubmit={submit}>
        <Button type="submit" variant="account-primary" ref={buttonRef}>
          Сохранить
        </Button>
        <ButtonLink to="/account" variant="account-primary" ref={linkRef}>
          Открыть аккаунт
        </ButtonLink>
      </form>
    </MemoryRouter>,
  );
  const button = screen.getByRole('button', { name: 'Сохранить' });
  const link = screen.getByRole('link', { name: 'Открыть аккаунт' });
  expect(buttonRef.current).toBe(button);
  expect(linkRef.current).toBe(link);
  expect(button).toHaveClass('demo-auth__submit', { exact: true });
  expect(link).toHaveClass('demo-auth__submit', { exact: true });
  expect(link).toHaveAttribute('href', '/account');
  await user.click(link);
  expect(submit).not.toHaveBeenCalled();
  await user.click(button);
  expect(submit).toHaveBeenCalledTimes(1);
});

function NavigationState() {
  const { pathname, search, hash, state } = useLocation();
  return <output aria-label="Текущий переход">{JSON.stringify({ pathname, search, hash, state })}</output>;
}

it('passes link destinations, router state, accessible labels and context-specific styles through', async () => {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <WorkbenchLink
        to="/scans?source=history#result"
        state={{ returnTo: '/account' }}
        className="inline-link"
        aria-label="Открыть результат"
      >
        Отчёт
      </WorkbenchLink>
      <NavigationState />
    </MemoryRouter>,
  );
  const link = screen.getByRole('link', { name: 'Открыть результат' });
  expect(link).toHaveAttribute('href', '/scans?source=history#result');
  expect(link).toHaveClass('workbench-v2__text-link inline-link', { exact: true });
  await user.click(link);
  expect(screen.getByLabelText('Текущий переход')).toHaveTextContent(
    JSON.stringify({
      pathname: '/scans',
      search: '?source=history',
      hash: '#result',
      state: { returnTo: '/account' },
    }),
  );
});

it('keeps the same live region as its message changes from empty to announced', () => {
  const { rerender } = render(<InlineStatus id="load-status" />);
  const status = screen.getByRole('status');
  expect(status).toBeEmptyDOMElement();
  rerender(<InlineStatus id="load-status">Проверка завершена</InlineStatus>);
  expect(screen.getByRole('status')).toBe(status);
  expect(status).toHaveAttribute('id', 'load-status');
  expect(status).toHaveAttribute('aria-atomic', 'true');
  expect(status).toHaveTextContent('Проверка завершена');
});

it('associates the password label and caller-owned validation with the unchanged native input', () => {
  const ref = createRef<HTMLInputElement>();
  render(
    <NewPasswordField
      label="Новый пароль"
      id="new-password"
      name="password"
      aria-describedby="password-error"
      aria-invalid
      ref={ref}
    />,
  );
  const field = screen.getByLabelText('Новый пароль');
  expect(ref.current).toBe(field);
  expect(field).toHaveAttribute('type', 'password');
  expect(field).toHaveAttribute('autocomplete', 'new-password');
  expect(field).toHaveAttribute('name', 'password');
  expect(field).toHaveAttribute('maxlength', '128');
  expect(field).toHaveAttribute('aria-describedby', 'password-error');
  expect(field).toHaveAttribute('aria-invalid', 'true');
  expect(field).toBeRequired();
});
