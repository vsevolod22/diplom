import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, afterEach, vi } from 'vitest';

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

import { usePasswordRecoveryStore } from '../../../src/features/auth/model/store/passwordRecoveryStore';
import { renderAuthRouter } from './test-env/auth-router';
import { resetAuthTestState } from './test-env/reset-auth-test-state';
import { server } from '../msw/server';

const TEST_API_BASE_URL = 'http://localhost';

describe('Auth формы: восстановление пароля', () => {
  beforeEach(() => {
    resetAuthTestState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('на шаге запроса кода возвращается на вход кнопкой назад', async () => {
    const { user, container } = renderAuthRouter('/auth/forgot-password');

    const backButton = container.querySelector('button[type="button"]');
    expect(backButton).not.toBeNull();

    await user.click(backButton as HTMLButtonElement);

    expect(await screen.findByRole('button', { name: 'Войти' })).toBeInTheDocument();
  });

  it('на шаге запроса кода держит кнопку отправки выключенной при невалидной почте', async () => {
    const { user } = renderAuthRouter('/auth/forgot-password');

    const submitButton = screen.getByRole('button', { name: 'Отправить код' });
    expect(submitButton).toBeDisabled();

    await user.type(screen.getByPlaceholderText('example@mail.com'), 'invalid-email');
    expect(submitButton).toBeDisabled();
  });

  it('на шаге запроса кода отправляет email и переходит к вводу кода', async () => {
    const { user } = renderAuthRouter('/auth/forgot-password');

    await user.type(screen.getByPlaceholderText('example@mail.com'), 'member@autobrief.test');
    await user.click(screen.getByRole('button', { name: 'Отправить код' }));

    expect(await screen.findByText('Введите код')).toBeInTheDocument();
  });

  it('на шаге запроса кода переводит в регистрацию по ссылке', async () => {
    const { user } = renderAuthRouter('/auth/forgot-password');

    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));

    expect(await screen.findByRole('button', { name: 'Зарегистрироваться' })).toBeInTheDocument();
  });

  it('на шаге ввода кода возвращается назад к вводу почты', async () => {
    usePasswordRecoveryStore.getState().setEmail('member@autobrief.test');
    const { user, container } = renderAuthRouter('/auth/verify-code');

    const backButton = container.querySelector('button[type="button"]');
    expect(backButton).not.toBeNull();

    await user.click(backButton as HTMLButtonElement);

    expect(await screen.findByText('Восстановление пароля')).toBeInTheDocument();
  });

  it('на шаге ввода кода блокирует отправку при неполном коде', async () => {
    usePasswordRecoveryStore.getState().setEmail('member@autobrief.test');

    const { user, container } = renderAuthRouter('/auth/verify-code');
    const submitButton = screen.getByRole('button', { name: 'Отправить код' });
    const otpInput = container.querySelector('input[data-input-otp]');

    expect(submitButton).toBeDisabled();
    expect(otpInput).not.toBeNull();

    await user.type(otpInput as HTMLInputElement, '123');
    expect(submitButton).toBeDisabled();
  });

  it('на шаге ввода кода успешно проверяет код и переводит на смену пароля', async () => {
    usePasswordRecoveryStore.getState().setEmail('member@autobrief.test');

    const { user, container } = renderAuthRouter('/auth/verify-code');
    const otpInput = container.querySelector('input[data-input-otp]');

    expect(otpInput).not.toBeNull();

    await user.type(otpInput as HTMLInputElement, '123456');
    await user.click(screen.getByRole('button', { name: 'Отправить код' }));

    expect(await screen.findByText('Создание нового пароля')).toBeInTheDocument();
  });

  it('на шаге ввода кода работает переход в регистрацию по ссылке', async () => {
    usePasswordRecoveryStore.getState().setEmail('member@autobrief.test');

    const { user } = renderAuthRouter('/auth/verify-code');
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));

    expect(await screen.findByRole('button', { name: 'Зарегистрироваться' })).toBeInTheDocument();
  });

  it('на шаге ввода кода после таймера позволяет отправить код повторно', async () => {
    let resendRequestsCount = 0;

    server.use(
      http.post(`${TEST_API_BASE_URL}/api/v1/auth/password-recovery/`, async () => {
        resendRequestsCount += 1;
        return HttpResponse.json({ message: 'Recovery code sent' });
      }),
    );

    usePasswordRecoveryStore.getState().setEmail('member@autobrief.test');
    vi.useFakeTimers();

    renderAuthRouter('/auth/verify-code');

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    const resendButton = await screen.findByRole('button', { name: 'Отправить повторно' });
    fireEvent.click(resendButton);

    await waitFor(() => {
      expect(resendRequestsCount).toBe(1);
    });
  });

  it('на шаге смены пароля показывает валидатор и после успеха возвращает на вход', async () => {
    usePasswordRecoveryStore.setState({
      email: 'member@autobrief.test',
      token: '00000000-0000-4000-8000-000000000123',
    });

    const { user } = renderAuthRouter('/auth/reset-password');

    const passwordField = screen.getAllByPlaceholderText('Введите пароль')[0];
    await user.click(passwordField);
    await user.type(passwordField, 'Aa1!aaaa');
    expect(await screen.findByText('Требования к паролю')).toBeInTheDocument();

    await user.type(screen.getAllByPlaceholderText('Введите пароль')[1], 'Aa1!aaaa');
    await user.click(screen.getByRole('button', { name: 'Применить' }));

    expect(await screen.findByRole('button', { name: 'Войти' })).toBeInTheDocument();
  });

  it('на шаге смены пароля возвращается назад к вводу кода', async () => {
    usePasswordRecoveryStore.setState({
      email: 'member@autobrief.test',
      token: '00000000-0000-4000-8000-000000000123',
    });

    const { user, container } = renderAuthRouter('/auth/reset-password');

    const backButton = container.querySelector('button[type="button"]');
    expect(backButton).not.toBeNull();

    await user.click(backButton as HTMLButtonElement);

    expect(await screen.findByText('Введите код')).toBeInTheDocument();
  });

  it('на шаге смены пароля работает переход в регистрацию по ссылке', async () => {
    usePasswordRecoveryStore.setState({
      email: 'member@autobrief.test',
      token: '00000000-0000-4000-8000-000000000123',
    });

    const { user } = renderAuthRouter('/auth/reset-password');

    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));

    expect(await screen.findByRole('button', { name: 'Зарегистрироваться' })).toBeInTheDocument();
  });
});
