import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const authRoot = path.resolve(repoRoot, 'src/features/auth');

const loginFormPath = path.resolve(authRoot, 'modules/login/LoginForm.tsx');
const registerFormPath = path.resolve(authRoot, 'modules/register/RegisterForm.tsx');
const forgotPasswordFormPath = path.resolve(authRoot, 'modules/reset-password/ForgotPasswordForm.tsx');
const verifyCodeFormPath = path.resolve(authRoot, 'modules/reset-password/VerifyCodeForm.tsx');
const resetPasswordFormPath = path.resolve(authRoot, 'modules/reset-password/ResetPasswordForm.tsx');
const authFormNavigationModulePath = path.resolve(
  authRoot,
  'model/modules/auth-form/auth-form-navigation.ts',
);
const authFormSubmitModulePath = path.resolve(authRoot, 'model/modules/auth-form/auth-form-submit.ts');
const authUiTypesPath = path.resolve(authRoot, 'model/ui-types.ts');
const passwordValidatorStateModulePath = path.resolve(
  authRoot,
  'model/modules/auth-form/password-validator-state.ts',
);

describe('TASK-151 auth component internal decomposition contracts', () => {
  it('extracts shared auth-form helpers into model/modules', () => {
    expect(fs.existsSync(authFormNavigationModulePath)).toBe(true);
    expect(fs.existsSync(authFormSubmitModulePath)).toBe(true);
    expect(fs.existsSync(passwordValidatorStateModulePath)).toBe(true);

    const navigationModule = fs.readFileSync(authFormNavigationModulePath, 'utf8');
    const submitModule = fs.readFileSync(authFormSubmitModulePath, 'utf8');
    const validatorModule = fs.readFileSync(passwordValidatorStateModulePath, 'utf8');

    expect(navigationModule).toContain('export const navigateToAuthRoute =');
    expect(navigationModule).toContain('export const createAuthRouteHandler =');

    expect(submitModule).toContain('export const buildRegisterSubmitPayload =');
    expect(submitModule).toContain('export const buildVerifyRecoveryCodePayload =');
    expect(submitModule).toContain('export const buildResetPasswordSubmitPayload =');

    expect(validatorModule).toContain('export const shouldShowPasswordValidator =');
  });

  it('auth forms delegate route handlers and submit payload mapping to extracted helpers', () => {
    const loginFormSource = fs.readFileSync(loginFormPath, 'utf8');
    const registerFormSource = fs.readFileSync(registerFormPath, 'utf8');
    const forgotPasswordFormSource = fs.readFileSync(forgotPasswordFormPath, 'utf8');
    const verifyCodeFormSource = fs.readFileSync(verifyCodeFormPath, 'utf8');
    const resetPasswordFormSource = fs.readFileSync(resetPasswordFormPath, 'utf8');

    expect(loginFormSource).toContain("from '../../model/modules/auth-form';");
    expect(loginFormSource).toContain('createAuthRouteHandler(navigate, \'forgotPassword\')');
    expect(loginFormSource).toContain('createAuthRouteHandler(navigate, \'register\')');
    expect(loginFormSource).toContain('navigateToAuthRoute(navigate, \'home\', { replace: true })');

    expect(registerFormSource).toContain('buildRegisterSubmitPayload(data)');
    expect(registerFormSource).toContain('createAuthRouteHandler(navigate, \'login\')');
    expect(registerFormSource).toContain('shouldShowPasswordValidator(passwordFocused, password)');
    expect(registerFormSource).not.toContain('full_name: data.fullName');

    expect(forgotPasswordFormSource).toContain('createAuthRouteHandler(navigate, \'login\')');
    expect(forgotPasswordFormSource).toContain('createAuthRouteHandler(navigate, \'register\')');
    expect(forgotPasswordFormSource).toContain('navigateToAuthRoute(navigate, \'verifyCode\')');

    expect(verifyCodeFormSource).toContain('buildVerifyRecoveryCodePayload({ email, code, canSubmitCode })');
    expect(verifyCodeFormSource).toContain('createAuthRouteHandler(navigate, \'forgotPassword\')');
    expect(verifyCodeFormSource).toContain('createAuthRouteHandler(navigate, \'register\')');
    expect(verifyCodeFormSource).toContain('navigateToAuthRoute(navigate, \'resetPassword\')');
    expect(verifyCodeFormSource).not.toContain('verifyCode({ email, code });');

    expect(resetPasswordFormSource).toContain('buildResetPasswordSubmitPayload({');
    expect(resetPasswordFormSource).toContain('createAuthRouteHandler(navigate, \'register\')');
    expect(resetPasswordFormSource).toContain('createAuthRouteHandler(navigate, \'verifyCode\')');
    expect(resetPasswordFormSource).toContain('shouldShowPasswordValidator(passwordFocused, newPassword)');
    expect(resetPasswordFormSource).not.toContain('new_password: data.newPassword');
  });

  it('extracts small auth UI props contracts into model/ui-types', () => {
    const verificationCodeInputSource = fs.readFileSync(
      path.resolve(authRoot, 'modules/reset-password/ui/VerificationCodeInput.tsx'),
      'utf8',
    );
    const authBackButtonSource = fs.readFileSync(
      path.resolve(authRoot, 'ui/AuthBackButton/AuthBackButton.tsx'),
      'utf8',
    );
    const authCardSource = fs.readFileSync(path.resolve(authRoot, 'ui/AuthCard/AuthCard.tsx'), 'utf8');
    const authFormWrapperSource = fs.readFileSync(
      path.resolve(authRoot, 'ui/AuthFormWrapper/AuthFormWrapper.tsx'),
      'utf8',
    );
    const authNavLinkSource = fs.readFileSync(
      path.resolve(authRoot, 'ui/AuthNavLink/AuthNavLink.tsx'),
      'utf8',
    );
    const passwordInputSource = fs.readFileSync(
      path.resolve(authRoot, 'ui/PasswordInput/PasswordInput.tsx'),
      'utf8',
    );
    const authUiTypesSource = fs.readFileSync(authUiTypesPath, 'utf8');

    expect(authUiTypesSource).toContain('export interface VerificationCodeInputProps');
    expect(authUiTypesSource).toContain('export interface AuthBackButtonProps');
    expect(authUiTypesSource).toContain('export interface AuthCardProps');
    expect(authUiTypesSource).toContain('export interface AuthFormWrapperProps');
    expect(authUiTypesSource).toContain('export interface AuthNavLinkProps');
    expect(authUiTypesSource).toContain('export interface PasswordInputProps');

    expect(verificationCodeInputSource).toContain("from '../../../model/ui-types';");
    expect(verificationCodeInputSource).not.toContain('interface VerificationCodeInputProps');

    expect(authBackButtonSource).toContain("from '../../model/ui-types';");
    expect(authBackButtonSource).not.toContain('interface AuthBackButtonProps');

    expect(authCardSource).toContain("from '../../model/ui-types';");
    expect(authCardSource).not.toContain('interface AuthCardProps');

    expect(authFormWrapperSource).toContain("from '../../model/ui-types';");
    expect(authFormWrapperSource).not.toContain('interface AuthFormWrapperProps');

    expect(authNavLinkSource).toContain("from '../../model/ui-types';");
    expect(authNavLinkSource).not.toContain('interface AuthNavLinkProps');

    expect(passwordInputSource).toContain("from '../../model/ui-types';");
    expect(passwordInputSource).not.toContain('interface PasswordInputProps');
  });
});
