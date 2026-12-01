import {
  normalizeWsBaseUrl,
  normalizeWsPath,
} from '@/shared/api/ws/model/modules/ws-url-normalization';

const wsScheme = `ws${'s'}`;

describe('ws-url-normalization', () => {
  test('normalizeWsBaseUrl trims spaces and trailing slashes', () => {
    expect(normalizeWsBaseUrl(`  ${wsScheme}://api.example.test///  `)).toBe(
      `${wsScheme}://api.example.test`,
    );
  });

  test('normalizeWsBaseUrl throws on empty values', () => {
    expect(() => normalizeWsBaseUrl('    ')).toThrow('WS base URL is required');
  });

  test('normalizeWsPath keeps explicit trailing slash and normalizes segments', () => {
    expect(normalizeWsPath('//ws/chat///')).toBe('/ws/chat/');
  });

  test('normalizeWsPath returns empty string for empty path', () => {
    expect(normalizeWsPath('')).toBe('');
  });
});
