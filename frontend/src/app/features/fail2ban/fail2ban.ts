import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { form, FormField, required, submit } from '@angular/forms/signals';

import { AuthService } from '../../core/auth.service';
import { Fail2banService } from '../../core/fail2ban.service';
import { BannedIp, Fail2banJail } from '../../core/fail2ban.models';
import { SortHeader } from '../../shared/sort-header/sort-header';
import { TableSearch } from '../../shared/table-search/table-search';
import { TableSort, compareText, matchesQuery } from '../../shared/table-sort';

/** Displayed sections. */
type Tab = 'overview' | 'policy' | 'log';

/** Sortable log columns; the message column is free text and stays unsorted. */
type LogColumn = 'date' | 'logger' | 'pid' | 'level';

/** A single fail2ban log line split into its fields. */
interface Fail2banLogEntry {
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

/** Compare two entries on a column, ascending. Dates, PIDs and levels sort numerically. */
function compareOn(column: LogColumn, a: Fail2banLogEntry, b: Fail2banLogEntry): number {
  switch (column) {
    case 'date':
      return (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0);
    case 'pid':
      // A missing PID reads as 0 and groups before the real ones.
      return Number(a.pid || 0) - Number(b.pid || 0);
    case 'level':
      // An unknown level sorts below DEBUG rather than between two known levels.
      return (LEVEL_RANK[a.level] ?? -1) - (LEVEL_RANK[b.level] ?? -1);
    default:
      return a[column].localeCompare(b[column]);
  }
}

/** Split a raw fail2ban log line; an unparsable line keeps its text in `message`. */
function parseLogLine(raw: string): Fail2banLogEntry {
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

@Component({
  selector: 'app-fail2ban',
  imports: [DatePipe, FormField, SortHeader, TableSearch],
  templateUrl: './fail2ban.html',
  styleUrl: './fail2ban.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Fail2ban {
  private readonly auth = inject(AuthService);
  private readonly fail2ban = inject(Fail2banService);
  private readonly router = inject(Router);

  protected readonly user = this.auth.user;
  protected readonly loggingOut = signal(false);

  protected readonly activeTab = signal<Tab>('overview');

  // ── Status / banned IPs ─────────────────────────────────────────────────────
  protected readonly jails = signal<Fail2banJail[]>([]);
  /** False when the mailserver started with ENABLE_FAIL2BAN=0: no daemon runs. */
  protected readonly fail2banEnabled = signal(true);
  protected readonly statusLoading = signal(true);
  protected readonly statusError = signal<string | null>(null);
  protected readonly actionSuccess = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly banning = signal(false);
  protected readonly unbanningIp = signal<string | null>(null);

  /** Flat list of banned IPs across all jails. */
  protected readonly bannedIps = computed<BannedIp[]>(() =>
    this.jails().flatMap((jail) => jail.banned_ips.map((ip) => ({ ip, jail: jail.name }))),
  );
  protected readonly totalBanned = computed(() => this.bannedIps().length);
  protected readonly bannedQuery = signal('');
  protected readonly jailFilter = signal('');
  protected readonly bannedSort = new TableSort<'ip' | 'jail'>({
    key: 'fail2ban-banned',
    columns: ['ip', 'jail'],
    column: 'ip',
  });
  protected readonly visibleBanned = computed(() => {
    const jail = this.jailFilter();
    const rows = this.bannedIps().filter(
      (b) => (!jail || b.jail === jail) && matchesQuery(this.bannedQuery(), b.ip),
    );
    return this.bannedSort.apply(rows, (column, a, b) =>
      column === 'ip'
        ? compareText(a.ip, b.ip)
        : compareText(a.jail, b.jail) || compareText(a.ip, b.ip),
    );
  });

  protected onJailFilter(event: Event): void {
    this.jailFilter.set((event.target as HTMLSelectElement).value);
  }

  protected readonly banModel = signal({ ip: '' });
  protected readonly banForm = form(this.banModel, (path) => {
    required(path.ip, { message: 'An IP address is required' });
  });

  // ── Ban policy ──────────────────────────────────────────────────────────────
  protected readonly policyLoading = signal(false);
  protected readonly policyLoaded = signal(false);
  protected readonly policyError = signal<string | null>(null);
  protected readonly policySuccess = signal<string | null>(null);
  protected readonly savingPolicy = signal(false);
  /** False while no fail2ban-jail.cf exists: the form shows the shipped defaults. */
  protected readonly policyConfigured = signal(false);
  protected readonly policyModel = signal({ bantime: 604800, findtime: 604800, maxretry: 6 });
  protected readonly policyForm = form(this.policyModel, (path) => {
    required(path.bantime, { message: 'A ban duration is required' });
    required(path.findtime, { message: 'A detection window is required' });
    required(path.maxretry, { message: 'A retry count is required' });
  });

  /** The raw fail2ban-fail2ban.cf, shown next to the policy it does not overlap. */
  protected readonly daemonConfig = signal('');
  protected readonly savingConfig = signal(false);

  // ── Log ─────────────────────────────────────────────────────────────────────
  protected readonly logLines = signal<string[]>([]);
  protected readonly logLoading = signal(false);
  protected readonly logLoaded = signal(false);
  protected readonly logError = signal<string | null>(null);

  protected readonly logFilter = signal('');
  protected readonly logSort = new TableSort<LogColumn>({
    key: 'fail2ban-log',
    columns: ['date', 'logger', 'pid', 'level'],
    column: 'date',
  });

  protected readonly logEntries = computed(() => this.logLines().map(parseLogLine));

  protected readonly filteredLog = computed(() => {
    const needle = this.logFilter().trim().toLowerCase();
    const entries = this.logEntries();
    if (!needle) {
      return entries;
    }
    return entries.filter((entry) => entry.raw.toLowerCase().includes(needle));
  });

  protected readonly visibleLog = computed(() => this.logSort.apply(this.filteredLog(), compareOn));

  constructor() {
    void this.loadStatus();
  }

  protected setTab(tab: Tab): void {
    this.activeTab.set(tab);
    if (tab === 'log' && !this.logLoaded()) {
      void this.loadLog();
    } else if (tab === 'policy' && !this.policyLoaded()) {
      void this.loadPolicy();
    }
  }

  /** Reload whatever the active tab shows. */
  protected refresh(): void {
    switch (this.activeTab()) {
      case 'log':
        void this.loadLog();
        break;
      case 'policy':
        void this.loadPolicy();
        break;
      default:
        void this.loadStatus();
    }
  }

  // ── Status / banned IPs ─────────────────────────────────────────────────────

  protected async loadStatus(): Promise<void> {
    this.statusLoading.set(true);
    this.statusError.set(null);
    try {
      const status = await this.fail2ban.getStatus();
      this.jails.set(status.jails);
      this.fail2banEnabled.set(status.fail2ban_enabled);
    } catch (err) {
      this.statusError.set(this.messageFor(err));
    } finally {
      this.statusLoading.set(false);
    }
  }

  protected onBan(): void {
    this.actionError.set(null);
    this.actionSuccess.set(null);
    submit(this.banForm, async () => {
      const ip = this.banModel().ip.trim();
      this.banning.set(true);
      try {
        await this.fail2ban.banIp(ip);
        this.actionSuccess.set(`IP ${ip} banned.`);
        this.banModel.set({ ip: '' });
        await this.loadStatus();
      } catch (err) {
        this.actionError.set(this.messageFor(err));
      } finally {
        this.banning.set(false);
      }
    });
  }

  protected async onUnban(ip: string): Promise<void> {
    if (!confirm(`Unban ${ip}?`)) {
      return;
    }
    this.actionError.set(null);
    this.actionSuccess.set(null);
    this.unbanningIp.set(ip);
    try {
      await this.fail2ban.unbanIp(ip);
      this.actionSuccess.set(`IP ${ip} unbanned.`);
      await this.loadStatus();
    } catch (err) {
      this.actionError.set(this.messageFor(err));
    } finally {
      this.unbanningIp.set(null);
    }
  }

  // ── Ban policy ──────────────────────────────────────────────────────────────

  protected async loadPolicy(): Promise<void> {
    this.policyLoading.set(true);
    this.policyError.set(null);
    try {
      const [policy, config] = await Promise.all([
        this.fail2ban.getPolicy(),
        this.fail2ban.getConfig(),
      ]);
      this.policyModel.set({
        bantime: policy.bantime,
        findtime: policy.findtime,
        maxretry: policy.maxretry,
      });
      this.policyConfigured.set(policy.configured);
      this.daemonConfig.set(config.content);
      this.policyLoaded.set(true);
    } catch (err) {
      this.policyError.set(this.messageFor(err));
    } finally {
      this.policyLoading.set(false);
    }
  }

  protected onSavePolicy(): void {
    this.policyError.set(null);
    this.policySuccess.set(null);
    submit(this.policyForm, async () => {
      const value = this.policyModel();
      const bantime = Number(value.bantime);
      const findtime = Number(value.findtime);
      const maxretry = Number(value.maxretry);
      if (![bantime, findtime].every((seconds) => Number.isInteger(seconds) && seconds >= 60)) {
        this.policyError.set('The ban duration and detection window must be at least 60 seconds.');
        return;
      }
      if (!Number.isInteger(maxretry) || maxretry < 1 || maxretry > 100) {
        this.policyError.set('The retry count must be between 1 and 100.');
        return;
      }
      this.savingPolicy.set(true);
      try {
        const policy = await this.fail2ban.setPolicy({ bantime, findtime, maxretry });
        this.policyConfigured.set(policy.configured);
        this.policySuccess.set('Policy saved. Restart the mailserver to apply it.');
      } catch (err) {
        this.policyError.set(this.messageFor(err));
      } finally {
        this.savingPolicy.set(false);
      }
    });
  }

  // ── Daemon configuration ────────────────────────────────────────────────────

  protected onDaemonConfig(event: Event): void {
    this.daemonConfig.set((event.target as HTMLTextAreaElement).value);
  }

  protected async onSaveConfig(): Promise<void> {
    this.policyError.set(null);
    this.policySuccess.set(null);
    this.savingConfig.set(true);
    try {
      const config = await this.fail2ban.setConfig(this.daemonConfig());
      this.daemonConfig.set(config.content);
      this.policySuccess.set('Daemon configuration saved. Restart the mailserver to apply it.');
    } catch (err) {
      this.policyError.set(this.messageFor(err));
    } finally {
      this.savingConfig.set(false);
    }
  }

  // ── Log ─────────────────────────────────────────────────────────────────────

  protected async loadLog(): Promise<void> {
    this.logLoading.set(true);
    this.logError.set(null);
    try {
      const log = await this.fail2ban.getLog();
      this.logLines.set(log.lines);
      this.logLoaded.set(true);
    } catch (err) {
      this.logError.set(this.messageFor(err));
    } finally {
      this.logLoading.set(false);
    }
  }

  protected onLogFilterInput(event: Event): void {
    this.logFilter.set((event.target as HTMLInputElement).value);
  }

  /** Colour a level badge by severity; anything unknown stays neutral. */
  protected levelBadgeClass(level: string): string {
    switch (level) {
      case 'CRITICAL':
      case 'ERROR':
        return 'text-bg-danger';
      case 'WARNING':
        return 'text-bg-warning';
      case 'NOTICE':
        return 'text-bg-info';
      default:
        return 'text-bg-light';
    }
  }

  // ── Misc ────────────────────────────────────────────────────────────────────

  protected async onLogout(): Promise<void> {
    this.loggingOut.set(true);
    try {
      await this.auth.logout();
      await this.router.navigate(['/login']);
    } finally {
      this.loggingOut.set(false);
    }
  }

  private messageFor(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 400) {
        return 'Invalid request. Fail2ban may be disabled — check ENABLE_FAIL2BAN and the IP.';
      }
      if (err.status === 502) {
        return 'The mailserver container could not be reached. Check the Docker socket mount.';
      }
      if (err.status === 422) {
        return 'Invalid input. Check the IP address and try again.';
      }
    }
    return 'Something went wrong. Please try again.';
  }
}
