import { matchPath } from 'react-router-dom';

const agreementPath = '/agreement';

export function safeAgreementReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) {
    return '/';
  }

  try {
    const origin = window.location.origin;
    const target = new URL(value, origin);

    if (
      target.origin !== origin ||
      target.pathname.startsWith('//') ||
      matchPath(agreementPath, decodeURI(target.pathname))
    ) {
      return '/';
    }

    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return '/';
  }
}
