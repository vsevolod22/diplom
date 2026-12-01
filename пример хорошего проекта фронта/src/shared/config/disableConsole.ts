const noop: (...args: any[]) => void = () => {};

const consoleMethods: (keyof Console)[] = [
  'log',
  'info',
  'debug',
  'warn',
  'error',
  'trace',
  'group',
  'groupCollapsed',
  'groupEnd',
];

export const disableConsoleInProd = () => {
  const consoleAny = console as unknown as Record<string, (...args: any[]) => void>;

  consoleMethods.forEach((method) => {
    // Override console methods to keep preview/prod output clean
    consoleAny[method] = noop;
  });

  // Prevent browser from logging runtime errors/unhandled rejections
  window.addEventListener('error', (event) => {
    event.preventDefault();
  });
  window.addEventListener('unhandledrejection', (event) => {
    event.preventDefault();
  });
};
