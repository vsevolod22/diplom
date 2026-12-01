const translateMock = jest.fn((key: string, options?: { defaultValue?: string }) => `translated:${key}:${options?.defaultValue ?? ''}`);

jest.mock('@/shared/config/i18n/i18n', () => ({
  __esModule: true,
  default: {
    t: (...args: Parameters<typeof translateMock>) => translateMock(...args),
  },
}));

import { formatErrorMessage } from '@/features/projects/model/api/format-project-error';

describe('format project error adapter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns undefined when detail is missing', () => {
    expect(formatErrorMessage(undefined)).toBeUndefined();
  });

  it('formats known string details through i18n translation map', () => {
    const result = formatErrorMessage('Bad Request');

    expect(result).toBe('translated:auth:api_errors.bad_request:Неверный запрос');
    expect(translateMock).toHaveBeenCalledWith('auth:api_errors.bad_request', { defaultValue: 'Неверный запрос' });
  });

  it('formats FastAPI-like validation entries with field names', () => {
    const result = formatErrorMessage([{ loc: ['body', 'email'], msg: 'Invalid credentials', type: 'value_error' }]);

    expect(result).toBe('email: translated:auth:api_errors.invalid_credentials:Неверные учетные данные');
  });

  it('returns original message when translation key is unknown', () => {
    expect(formatErrorMessage('Totally custom error')).toBe('Totally custom error');
  });
});
