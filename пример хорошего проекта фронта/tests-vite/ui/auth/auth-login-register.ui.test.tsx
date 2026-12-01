import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('react-router-dom');

  return {
    ...actual,
    useNavigation: () => ({
      state: 'idle',
      location: null,
      formData: undefined,
      formMethod: undefined,
      formAction: undefined,
      formEncType: undefined,
    }),
  };
});

import { renderAuthRouter } from './test-env/auth-router';
import { resetAuthTestState } from './test-env/reset-auth-test-state';
import { server } from '../msw/server';

const TEST_API_BASE_URL = 'http://localhost';

describe('Auth формы: вход и регистрация', () => {
  beforeEach(() => {
    resetAuthTestState();
  });

  it('на входе показывает ошибки валидации пустых и некорректных полей', async () => {
    const { user } = renderAuthRouter('/auth/login');

    await user.click(screen.getByRole('button', { name: 'Войти' }));
    expect(await screen.findAllByText('Это поле обязательно для заполнения')).toHaveLength(2);

    await user.type(screen.getByPlaceholderText('example@mail.com'), 'invalid-email');
    await user.tab();
    expect(await screen.findByText('Введите корректный email адрес')).toBeInTheDocument();
  });

  it('отправляет форму входа кнопкой и переводит на главную', async () => {
    const { user } = renderAuthRouter('/auth/login');

    await user.type(screen.getByPlaceholderText('example@mail.com'), 'member@autobrief.test');
    await user.type(screen.getByPlaceholderText('Введите пароль'), 'Aa1!aaaa');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByText('Домашняя страница')).toBeInTheDocument();
  });

  it('отправляет форму входа клавишей Enter', async () => {
    const { user } = renderAuthRouter('/auth/login');

    await user.type(screen.getByPlaceholderText('example@mail.com'), 'member@autobrief.test');
    await user.type(screen.getByPlaceholderText('Введите пароль'), 'Aa1!aaaa{Enter}');

    expect(await screen.findByText('Домашняя страница')).toBeInTheDocument();
  });

  it('показывает серверную ошибку входа', async () => {
    server.use(
      http.post(`${TEST_API_BASE_URL}/api/v1/auth/login/access-token/`, async () => {
        return HttpResponse.json({ detail: 'Invalid email or password' }, { status: 401 });
      }),
    );

    const { user } = renderAuthRouter('/auth/login');

    await user.type(screen.getByPlaceholderText('example@mail.com'), 'member@autobrief.test');
    await user.type(screen.getByPlaceholderText('Введите пароль'), 'Aa1!aaaa');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByText('Неверный email или пароль')).toBeInTheDocument();
  });

  it('переходит со входа на восстановление и регистрацию', async () => {
    const { user } = renderAuthRouter('/auth/login');

    await user.click(screen.getByRole('button', { name: /Забыли пароль/i }));
    expect(await screen.findByText('Восстановление пароля')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));
    expect(await screen.findByRole('button', { name: 'Зарегистрироваться' })).toBeInTheDocument();
  });

  it('не отправляет регистрацию без согласия с условиями', async () => {
    const { user } = renderAuthRouter('/auth/register');

    await user.type(screen.getByPlaceholderText('Имя Фамилия'), 'Иван Тестовый');
    await user.type(screen.getByPlaceholderText('example@mail.com'), 'member@autobrief.test');

    const passwordFields = screen.getAllByPlaceholderText('Введите пароль');
    await user.type(passwordFields[0], 'Aa1!aaaa');
    await user.type(passwordFields[1], 'Aa1!aaaa');

    const submitButton = screen.getByRole('button', { name: 'Зарегистрироваться' });
    expect(submitButton).toBeDisabled();
  });

  it('в регистрации содержит ссылки на оферту и политику конфиденциальности', () => {
    renderAuthRouter('/auth/register');

    const offerLink = screen.getByRole('link', { name: 'Пользовательского соглашения' });
    const privacyLink = screen.getByRole('link', { name: 'Политикой конфиденциальности' });

    expect(offerLink).toHaveAttribute('target', '_blank');
    expect(offerLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(offerLink).toHaveAttribute('href');

    expect(privacyLink).toHaveAttribute('target', '_blank');
    expect(privacyLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(privacyLink).toHaveAttribute('href');
  });

  it('показывает валидатор пароля при вводе в регистрации', async () => {
    const { user } = renderAuthRouter('/auth/register');

    const passwordField = screen.getAllByPlaceholderText('Введите пароль')[0];
    await user.click(passwordField);
    await user.type(passwordField, 'Aa1!');

    expect(await screen.findByText('Требования к паролю')).toBeInTheDocument();
  });

  it('успешно отправляет регистрацию и переводит на главную', async () => {
    const { user } = renderAuthRouter('/auth/register');

    await user.type(screen.getByPlaceholderText('Имя Фамилия'), 'Иван Тестовый');
    await user.type(screen.getByPlaceholderText('example@mail.com'), 'member@autobrief.test');

    const passwordFields = screen.getAllByPlaceholderText('Введите пароль');
    await user.type(passwordFields[0], 'Aa1!aaaa');
    await user.type(passwordFields[1], 'Aa1!aaaa');

    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));

    expect(await screen.findByText('Домашняя страница')).toBeInTheDocument();
  });

  it('показывает серверную ошибку регистрации', async () => {
    server.use(
      http.post(`${TEST_API_BASE_URL}/api/v1/auth/users/signup/`, async () => {
        return HttpResponse.json({ detail: 'Email already exists' }, { status: 400 });
      }),
    );

    const { user } = renderAuthRouter('/auth/register');

    await user.type(screen.getByPlaceholderText('Имя Фамилия'), 'Иван Тестовый');
    await user.type(screen.getByPlaceholderText('example@mail.com'), 'member@autobrief.test');

    const passwordFields = screen.getAllByPlaceholderText('Введите пароль');
    await user.type(passwordFields[0], 'Aa1!aaaa');
    await user.type(passwordFields[1], 'Aa1!aaaa');

    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));

    expect(await screen.findByText('Email уже существует')).toBeInTheDocument();
  });

  it('переходит с регистрации на вход по ссылке', async () => {
    const { user } = renderAuthRouter('/auth/register');

    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByRole('button', { name: 'Войти' })).toBeInTheDocument();
  });
});
