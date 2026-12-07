/** Sortable log columns; the message column is free text and stays unsorted. */
export type LogColumn = 'date' | 'logger' | 'pid' | 'level';

/** A single fail2ban log line split into its fields. */
export interface Fail2banLogEntry {
  date: Date | null;
  timestamp: string;
  logger: string;
  pid: string;
  level: string;
  message: string;
  raw: string;
}

/**
 * `<date> <time>,<ms> <logger> [<pid>]: <level> <message>`, as written by
 * fail2ban's default log format — for instance
 * `2025-07-09 12:34:56,789 fail2ban.filter [143]: INFO [postfix] Found 203.0.113.42`.
 */
const LOG_LINE =
  /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2},\d{3})\s+(\S+)\s+\[(\d+)\]:\s+(\S+)\s+(.*)$/;

/** Loggers are all namespaced under `fail2ban.`; the prefix carries no information. */
const LOGGER_PREFIX = 'fail2ban.';

/** Severity order, so sorting on the level groups the worrying lines together. */
const LEVEL_RANK: Record<string, number> = {
  DEBUG: 0,
  INFO: 1,
  NOTICE: 2,
  WARNING: 3,
  ERROR: 4,
  CRITICAL: 5,
};

/** Compare two levels by severity; an unknown level sorts below DEBUG. */
export function compareLevels(a: string, b: string): number {
  return (LEVEL_RANK[a] ?? -1) - (LEVEL_RANK[b] ?? -1);
}

/** Compare two entries on a column, ascending. Dates, PIDs and levels sort numerically. */
export function compareOn(column: LogColumn, a: Fail2banLogEntry, b: Fail2banLogEntry): number {
  switch (column) {
    case 'date':
      return (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0);
    case 'pid':
      // A missing PID reads as 0 and groups before the real ones.
      return Number(a.pid || 0) - Number(b.pid || 0);
    case 'level':
      // An unknown level sorts below DEBUG rather than between two known levels.
      return compareLevels(a.level, b.level);
    default:
      return a[column].localeCompare(b[column]);
  }
}

/** Split a raw fail2ban log line; an unparsable line keeps its text in `message`. */
export function parseLogLine(raw: string): Fail2banLogEntry {
  const match = LOG_LINE.exec(raw);
  if (!match) {
    return { date: null, timestamp: '', logger: '', pid: '', level: '', message: raw, raw };
  }
  const [, timestamp, logger, pid, level, message] = match;
  // `2025-07-09 12:34:56,789` is not a format `Date` parses; ISO 8601 local time is.
  const date = new Date(timestamp.replace(' ', 'T').replace(',', '.'));
  return {
    date: Number.isNaN(date.getTime()) ? null : date,
    timestamp,
    logger: logger.startsWith(LOGGER_PREFIX) ? logger.slice(LOGGER_PREFIX.length) : logger,
    pid,
    level,
    message,
    raw,
  };
}
