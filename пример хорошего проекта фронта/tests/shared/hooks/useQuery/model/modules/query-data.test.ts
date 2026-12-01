import { resolveQueryData } from '@/shared/hooks/useQuery/model/modules/query-data';

describe('resolveQueryData', () => {
  it('returns selected data when select mapper is provided', () => {
    const payload = { id: 42, name: 'Wave B' };

    const selected = resolveQueryData(payload, (data) => `${data.id}:${data.name}`);

    expect(selected).toBe('42:Wave B');
  });

  it('returns original data when select mapper is not provided', () => {
    const payload = { ok: true };

    const selected = resolveQueryData(payload);

    expect(selected).toBe(payload);
  });
});
