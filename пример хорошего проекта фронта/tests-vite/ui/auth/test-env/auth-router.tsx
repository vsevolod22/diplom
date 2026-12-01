import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { LoginForm } from '../../../../src/features/auth/modules/login/LoginForm';
import { RegisterForm } from '../../../../src/features/auth/modules/register/RegisterForm';
import { ForgotPasswordForm } from '../../../../src/features/auth/modules/reset-password/ForgotPasswordForm';
import { VerifyCodeForm } from '../../../../src/features/auth/modules/reset-password/VerifyCodeForm';
import { ResetPasswordForm } from '../../../../src/features/auth/modules/reset-password/ResetPasswordForm';
import { renderWithProviders } from '../../test-env/render-with-providers';

/**
 * Рендерит мини-приложение auth для интеграционных сценариев форм и переходов.
 */
export const renderAuthRouter = (initialPath = '/auth/login') => {
  return renderWithProviders(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/" element={<div>Домашняя страница</div>} />
        <Route path="/auth/login" element={<LoginForm />} />
        <Route path="/auth/register" element={<RegisterForm />} />
        <Route path="/auth/forgot-password" element={<ForgotPasswordForm />} />
        <Route path="/auth/verify-code" element={<VerifyCodeForm />} />
        <Route path="/auth/reset-password" element={<ResetPasswordForm />} />
        <Route path="*" element={<div>Страница не найдена</div>} />
      </Routes>
    </MemoryRouter>,
  );
};
