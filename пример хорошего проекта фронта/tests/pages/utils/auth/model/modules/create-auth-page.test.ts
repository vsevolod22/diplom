import type { ComponentType } from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { createAuthPage } from '@/pages/utils/auth/model/modules/create-auth-page';

const AUTH_PAGE_CONTAINER_CLASS = 'flex min-h-screen w-full items-center justify-center bg-background sm:p-4';

describe('createAuthPage', () => {
  it('renders provided form component inside shared auth page container', () => {
    const TestForm = () => createElement('form', { 'data-testid': 'test-auth-form' }, 'Auth');
    const AuthPage = createAuthPage(TestForm);

    const html = renderToStaticMarkup(createElement(AuthPage));

    expect(html).toContain('data-testid="test-auth-form"');
    expect(html).toContain(`class="${AUTH_PAGE_CONTAINER_CLASS}"`);
  });

  it('uses form displayName when building page displayName', () => {
    const TestForm = (() => createElement('div')) as ComponentType;
    TestForm.displayName = 'TestForm';

    const AuthPage = createAuthPage(TestForm);

    expect(AuthPage.displayName).toBe('AuthPage(TestForm)');
  });

  it('falls back to FormComponent when form has no explicit name', () => {
    const AuthPage = createAuthPage((() => createElement('div')) as ComponentType);

    expect(AuthPage.displayName).toBe('AuthPage(FormComponent)');
  });
});
