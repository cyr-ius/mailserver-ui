import { compareLevels, compareOn, parseLogLine } from './fail2ban-log-parser';

const LINE = '2025-07-09 12:34:56,789 fail2ban.filter [143]: INFO [postfix] Found 203.0.113.42';

describe('fail2ban log parser', () => {
  it('splits a line into its fields and drops the logger prefix', () => {
    const entry = parseLogLine(LINE);

    expect(entry).toMatchObject({
      timestamp: '2025-07-09 12:34:56,789',
      logger: 'filter',
      pid: '143',
      level: 'INFO',
      message: '[postfix] Found 203.0.113.42',
    });
    expect(entry.date).toBeInstanceOf(Date);
  });

  it('keeps an unparsable line whole in the message', () => {
    expect(parseLogLine('garbage')).toMatchObject({ date: null, level: '', message: 'garbage' });
  });

  it('orders levels by severity and entries by date', () => {
    expect(compareLevels('ERROR', 'INFO')).toBeGreaterThan(0);
    expect(compareLevels('UNKNOWN', 'DEBUG')).toBeLessThan(0);

    const early = parseLogLine(LINE);
    const late = parseLogLine(LINE.replace('12:34:56', '12:40:00'));
    expect(compareOn('date', early, late)).toBeLessThan(0);
  });
});
