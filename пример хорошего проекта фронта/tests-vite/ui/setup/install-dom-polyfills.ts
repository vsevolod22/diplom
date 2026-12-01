import { vi } from 'vitest';

class ResizeObserverMock implements ResizeObserver {
  observe() {}

  unobserve() {}

  disconnect() {}
}

class IntersectionObserverMock implements IntersectionObserver {
  readonly root = null;

  readonly rootMargin = '0px';

  readonly thresholds = [0];

  disconnect() {}

  observe() {}

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  unobserve() {}
}

const createMediaQueryList = (query: string): MediaQueryList => ({
  matches: false,
  media: query,
  onchange: null,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  dispatchEvent: vi.fn(() => true),
});

export const installDomPolyfills = () => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn((query: string) => createMediaQueryList(query)),
  });

  Object.defineProperty(window, 'ResizeObserver', {
    writable: true,
    value: ResizeObserverMock,
  });

  Object.defineProperty(globalThis, 'ResizeObserver', {
    writable: true,
    value: ResizeObserverMock,
  });

  Object.defineProperty(window, 'IntersectionObserver', {
    writable: true,
    value: IntersectionObserverMock,
  });

  Object.defineProperty(globalThis, 'IntersectionObserver', {
    writable: true,
    value: IntersectionObserverMock,
  });

  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  window.HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  window.HTMLElement.prototype.releasePointerCapture = vi.fn();
  document.elementFromPoint = vi.fn(() => null);
  URL.createObjectURL = vi.fn(() => 'blob:test-file');
  URL.revokeObjectURL = vi.fn();

  // Выравнивает web-конструкторы между jsdom и глобальной средой Node,
  // чтобы Data Router мог безопасно создавать Request с signal.
  if (typeof window.Request === 'function') {
    Object.defineProperty(globalThis, 'Request', {
      writable: true,
      value: window.Request,
    });
  }

  if (typeof window.Response === 'function') {
    Object.defineProperty(globalThis, 'Response', {
      writable: true,
      value: window.Response,
    });
  }

  if (typeof window.Headers === 'function') {
    Object.defineProperty(globalThis, 'Headers', {
      writable: true,
      value: window.Headers,
    });
  }

  if (typeof window.AbortController === 'function') {
    Object.defineProperty(globalThis, 'AbortController', {
      writable: true,
      value: window.AbortController,
    });
  }

  if (typeof window.AbortSignal === 'function') {
    Object.defineProperty(globalThis, 'AbortSignal', {
      writable: true,
      value: window.AbortSignal,
    });
  }
};
