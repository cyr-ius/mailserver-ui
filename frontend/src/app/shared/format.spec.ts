import { formatAge, formatBytes } from './format';

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [512, '512 B'],
    [1536, '1.5 KB'],
    [1610612736, '1.5 GB'],
    [150 * 1024 ** 2, '150 MB'],
  ])('%i → %s', (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});

describe('formatAge', () => {
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

  it.each([
    [null, '—'],
    ['not a date', '—'],
    [ago(10_000), 'just now'],
    [ago(5 * 60_000), '5m ago'],
    [ago(3 * 3_600_000), '3h ago'],
    [ago(2 * 86_400_000), '2d ago'],
  ])('%s → %s', (iso, expected) => {
    expect(formatAge(iso)).toBe(expected);
  });
});
