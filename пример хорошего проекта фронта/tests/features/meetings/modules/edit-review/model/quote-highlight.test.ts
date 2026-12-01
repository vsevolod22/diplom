import {
  findQuoteTextRange,
  normalizeTextWithWhitespaceMap,
} from '@/features/meetings/review/model/quote-highlight';

describe('quote-highlight model helpers', () => {
  it('normalizes consecutive whitespace and keeps source index mapping', () => {
    const result = normalizeTextWithWhitespaceMap('A  B\nC');

    expect(result.normalized).toBe('A B C');
    expect(result.map).toEqual([0, 1, 3, 4, 5]);
  });

  it('finds direct text range without normalization fallback', () => {
    const result = findQuoteTextRange('hello world', 'world');

    expect(result).toEqual({ start: 6, end: 11 });
  });

  it('finds text range across collapsed whitespace sequences', () => {
    const result = findQuoteTextRange('Alpha  \nBeta   Gamma', 'Beta Gamma');

    expect(result).toEqual({ start: 8, end: 20 });
  });

  it('returns null for empty normalized query', () => {
    const result = findQuoteTextRange('Alpha Beta', '   ');

    expect(result).toBeNull();
  });

  it('returns null when target text is missing', () => {
    const result = findQuoteTextRange('Alpha Beta', 'Omega');

    expect(result).toBeNull();
  });
});
