import { hasSameOriginReferrer } from '@/shared/utils/navigation';

describe('navigation utils', () => {
  it('returns true only for same-origin referrers', () => {
    expect(hasSameOriginReferrer('https://app.example.com/meetings/1', 'https://app.example.com')).toBe(true);
    expect(hasSameOriginReferrer('https://google.com/search', 'https://app.example.com')).toBe(false);
    expect(hasSameOriginReferrer('', 'https://app.example.com')).toBe(false);
    expect(hasSameOriginReferrer('not a url', 'https://app.example.com')).toBe(false);
  });
});
