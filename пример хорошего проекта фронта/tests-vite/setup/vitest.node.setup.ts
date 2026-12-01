import { afterEach, vi } from 'vitest';

// Поддерживает существующие тесты, которые используют интерфейс в стиле Jest.
(globalThis as typeof globalThis & { jest: typeof vi }).jest = vi;

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});
