import { msg } from '../core/i18n/i18n.service';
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
    [null, msg('common.noValue')],
    ['not a date', msg('common.noValue')],
    [ago(10_000), msg('common.justNow')],
    [ago(5 * 60_000), msg('common.minutesAgo', { count: 5 })],
    [ago(3 * 3_600_000), msg('common.hoursAgo', { count: 3 })],
    [ago(2 * 86_400_000), msg('common.daysAgo', { count: 2 })],
  ])('%s → %o', (iso, expected) => {
    expect(formatAge(iso)).toEqual(expected);
  });
});
