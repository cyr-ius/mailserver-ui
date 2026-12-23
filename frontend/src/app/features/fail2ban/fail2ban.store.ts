import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { form, required, submit } from '@angular/forms/signals';

import { Fail2banService } from '../../core/fail2ban.service';
import { BannedIp, Fail2banJail } from '../../core/fail2ban.models';
import { I18nService, Message, fieldMessage, msg } from '../../core/i18n/i18n.service';
import { TableSort, compareText, matchesQuery } from '../../shared/table-sort';
import { LogColumn, compareLevels, compareOn, parseLogLine } from './fail2ban-log-parser';

/** Displayed sections. */
export type Tab = 'overview' | 'policy' | 'log';

/**
 * State and actions shared by the tabs of the fail2ban page. Provided by the page, so it lives
 * as long as the page: switching tabs keeps the forms, filters and messages.
 */
@Injectable()
export class Fail2banStore {
  private readonly fail2ban = inject(Fail2banService);
  private readonly i18n = inject(I18nService);

  readonly activeTab = signal<Tab>('overview');

  // ── Status / banned IPs ─────────────────────────────────────────────────────
  readonly jails = signal<Fail2banJail[]>([]);
  /** False when the mailserver started with ENABLE_FAIL2BAN=0: no daemon runs. */
  readonly fail2banEnabled = signal(true);
  readonly statusLoading = signal(true);
  readonly statusError = signal<Message | null>(null);
  readonly actionSuccess = signal<Message | null>(null);
  readonly actionError = signal<Message | null>(null);
  readonly banning = signal(false);
  readonly unbanningIp = signal<string | null>(null);

  /** Flat list of banned IPs across all jails. */
  readonly bannedIps = computed<BannedIp[]>(() =>
    this.jails().flatMap(jail => jail.banned_ips.map(ip => ({ ip, jail: jail.name })))
  );
  readonly totalBanned = computed(() => this.bannedIps().length);
  readonly bannedQuery = signal('');
  readonly jailFilter = signal('');
  readonly bannedSort = new TableSort<'ip' | 'jail'>({
    key: 'fail2ban-banned',
    columns: ['ip', 'jail'],
    column: 'ip',
  });
  readonly visibleBanned = computed(() => {
    const jail = this.jailFilter();
    const rows = this.bannedIps().filter(
      b => (!jail || b.jail === jail) && matchesQuery(this.bannedQuery(), b.ip)
    );
    return this.bannedSort.apply(rows, (column, a, b) =>
      column === 'ip'
        ? compareText(a.ip, b.ip)
        : compareText(a.jail, b.jail) || compareText(a.ip, b.ip)
    );
  });

  readonly banModel = signal({ ip: '' });
  readonly banForm = form(this.banModel, path => {
    required(path.ip, fieldMessage('fail2ban.ipRequired'));
  });

  // ── Ban policy ──────────────────────────────────────────────────────────────
  readonly policyLoading = signal(false);
  readonly policyLoaded = signal(false);
  readonly policyError = signal<Message | null>(null);
  readonly policySuccess = signal<Message | null>(null);
  readonly savingPolicy = signal(false);
  /** False while no fail2ban-jail.cf exists: the form shows the shipped defaults. */
  readonly policyConfigured = signal(false);
  readonly policyModel = signal({ bantime: 604800, findtime: 604800, maxretry: 6 });
  readonly policyForm = form(this.policyModel, path => {
    required(path.bantime, fieldMessage('fail2ban.bantimeRequired'));
    required(path.findtime, fieldMessage('fail2ban.findtimeRequired'));
    required(path.maxretry, fieldMessage('fail2ban.maxretryRequired'));
  });

  /** The raw fail2ban-fail2ban.cf, shown next to the policy it does not overlap. */
  readonly daemonConfig = signal('');
  readonly savingConfig = signal(false);

  // ── Log ─────────────────────────────────────────────────────────────────────
  readonly logLines = signal<string[]>([]);
  readonly logLoading = signal(false);
  readonly logLoaded = signal(false);
  readonly logError = signal<Message | null>(null);

  readonly logFilter = signal('');
  /** Level (INFO, WARNING…) the log is narrowed to; empty keeps every level. */
  readonly logLevelFilter = signal('');
  readonly logSort = new TableSort<LogColumn>({
    key: 'fail2ban-log',
    columns: ['date', 'logger', 'pid', 'level'],
    column: 'date',
  });

  readonly logEntries = computed(() => this.logLines().map(parseLogLine));

  /** Levels present in the log, in severity order. */
  readonly logLevels = computed(() =>
    [...new Set(this.logEntries().map(entry => entry.level))].filter(Boolean).sort(compareLevels)
  );

  readonly filteredLog = computed(() => {
    const needle = this.logFilter().trim().toLowerCase();
    const level = this.logLevelFilter();
    return this.logEntries().filter(
      entry =>
        (!level || entry.level === level) && (!needle || entry.raw.toLowerCase().includes(needle))
    );
  });

  readonly visibleLog = computed(() => this.logSort.apply(this.filteredLog(), compareOn));

  setTab(tab: Tab): void {
    this.activeTab.set(tab);
    if (tab === 'log' && !this.logLoaded()) {
      void this.loadLog();
    } else if (tab === 'policy' && !this.policyLoaded()) {
      void this.loadPolicy();
    }
  }

  /** Reload whatever the active tab shows. */
  refresh(): void {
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

  async loadStatus(): Promise<void> {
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

  onBan(): void {
    this.actionError.set(null);
    this.actionSuccess.set(null);
    submit(this.banForm, async () => {
      const ip = this.banModel().ip.trim();
      this.banning.set(true);
      try {
        await this.fail2ban.banIp(ip);
        this.actionSuccess.set(msg('fail2ban.ipBanned', { ip }));
        this.banForm().reset({ ip: '' });
        await this.loadStatus();
      } catch (err) {
        this.actionError.set(this.messageFor(err));
      } finally {
        this.banning.set(false);
      }
    });
  }

  async onUnban(ip: string): Promise<void> {
    if (!confirm(this.i18n.translate('fail2ban.confirmUnban', { ip }))) {
      return;
    }
    this.actionError.set(null);
    this.actionSuccess.set(null);
    this.unbanningIp.set(ip);
    try {
      await this.fail2ban.unbanIp(ip);
      this.actionSuccess.set(msg('fail2ban.ipUnbanned', { ip }));
      await this.loadStatus();
    } catch (err) {
      this.actionError.set(this.messageFor(err));
    } finally {
      this.unbanningIp.set(null);
    }
  }

  // ── Ban policy ──────────────────────────────────────────────────────────────

  async loadPolicy(): Promise<void> {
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

  onSavePolicy(): void {
    this.policyError.set(null);
    this.policySuccess.set(null);
    submit(this.policyForm, async () => {
      const value = this.policyModel();
      const bantime = Number(value.bantime);
      const findtime = Number(value.findtime);
      const maxretry = Number(value.maxretry);
      if (![bantime, findtime].every(seconds => Number.isInteger(seconds) && seconds >= 60)) {
        this.policyError.set(msg('fail2ban.windowTooShort'));
        return;
      }
      if (!Number.isInteger(maxretry) || maxretry < 1 || maxretry > 100) {
        this.policyError.set(msg('fail2ban.retryOutOfRange'));
        return;
      }
      this.savingPolicy.set(true);
      try {
        const policy = await this.fail2ban.setPolicy({ bantime, findtime, maxretry });
        this.policyConfigured.set(policy.configured);
        this.policySuccess.set(msg('fail2ban.policySaved'));
      } catch (err) {
        this.policyError.set(this.messageFor(err));
      } finally {
        this.savingPolicy.set(false);
      }
    });
  }

  // ── Daemon configuration ────────────────────────────────────────────────────

  async onSaveConfig(): Promise<void> {
    this.policyError.set(null);
    this.policySuccess.set(null);
    this.savingConfig.set(true);
    try {
      const config = await this.fail2ban.setConfig(this.daemonConfig());
      this.daemonConfig.set(config.content);
      this.policySuccess.set(msg('fail2ban.daemonSaved'));
    } catch (err) {
      this.policyError.set(this.messageFor(err));
    } finally {
      this.savingConfig.set(false);
    }
  }

  // ── Log ─────────────────────────────────────────────────────────────────────

  async loadLog(): Promise<void> {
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

  private messageFor(err: unknown): Message {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 400) {
        return msg('fail2ban.invalidRequest');
      }
      if (err.status === 502) {
        return msg('common.containerUnreachable');
      }
      if (err.status === 422) {
        return msg('fail2ban.invalidIp');
      }
    }
    return msg('common.somethingWentWrong');
  }
}
