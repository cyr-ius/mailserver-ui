import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  WritableSignal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../core/auth.service';
import { Fail2banService } from '../../core/fail2ban.service';
import { Fail2banStatus } from '../../core/fail2ban.models';
import { GroupsService } from '../../core/groups.service';
import { Mailbox, MailboxUsageSummary } from '../../core/mailbox.models';
import { MailboxesService } from '../../core/mailboxes.service';
import { MailserverService } from '../../core/mailserver.service';
import {
  DkimKey,
  MailStats,
  MailserverEnvironment,
  QueueSummary,
  ServiceStatus,
  TlsCertificate,
} from '../../core/mailserver.models';
import { UsersService } from '../../core/users.service';
import { mailserverErrorMessage } from '../mailserver/mailserver.utils';
import { formatBytes } from '../../shared/format';
import { AccountsCard, AccountsOverview } from './accounts-card/accounts-card';
import { BannedIpsCard } from './banned-ips-card/banned-ips-card';
import { DkimCard } from './dkim-card/dkim-card';
import { EnvironmentCard } from './environment-card/environment-card';
import { LargestMailboxesCard } from './largest-mailboxes-card/largest-mailboxes-card';
import { MailActivityCard } from './mail-activity-card/mail-activity-card';
import { QueueCard } from './queue-card/queue-card';
import { ServicesCard } from './services-card/services-card';
import { TlsCard } from './tls-card/tls-card';
import { Tile } from './tile';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

@Component({
  selector: 'app-dashboard',
  imports: [
    RouterLink,
    AccountsCard,
    BannedIpsCard,
    DkimCard,
    EnvironmentCard,
    LargestMailboxesCard,
    MailActivityCard,
    QueueCard,
    ServicesCard,
    TlsCard,
    TranslatePipe,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard {
  private readonly auth = inject(AuthService);
  private readonly mailboxesService = inject(MailboxesService);
  private readonly fail2banService = inject(Fail2banService);
  private readonly mailserverService = inject(MailserverService);
  private readonly usersService = inject(UsersService);
  private readonly groupsService = inject(GroupsService);

  protected readonly user = this.auth.user;
  protected readonly isAdmin = this.auth.isAdmin;
  protected readonly canManageMailboxes = this.auth.canManageMailboxes;
  protected readonly refreshing = signal(false);

  protected readonly formatBytes = formatBytes;

  // ── Tiles ───────────────────────────────────────────────────────────────────
  // Mailbox managers see the first two; everything else is admin-only.

  protected readonly mailboxes = this.tile<Mailbox[]>();
  protected readonly usage = this.tile<MailboxUsageSummary>();
  protected readonly queue = this.tile<QueueSummary>();
  protected readonly fail2ban = this.tile<Fail2banStatus>();
  protected readonly tls = this.tile<TlsCertificate>();
  protected readonly dkim = this.tile<DkimKey[]>();
  protected readonly services = this.tile<ServiceStatus[]>();
  protected readonly stats = this.tile<MailStats>();
  protected readonly environment = this.tile<MailserverEnvironment>();
  protected readonly accounts = this.tile<AccountsOverview>();

  // ── Derived views ───────────────────────────────────────────────────────────

  /** Every domain the mailboxes span; the mailserver hosts exactly these. */
  protected readonly domains = computed(() => {
    const mailboxes = this.mailboxes().data;
    return mailboxes ? [...new Set(mailboxes.map(m => m.domain))].sort() : [];
  });

  /** Share of the aggregate quota consumed, or null when any account is unlimited. */
  protected readonly storagePercent = computed(() => {
    const summary = this.usage().data;
    if (!summary?.total_limit_bytes) {
      return null;
    }
    return Math.min(Math.round((summary.total_used_bytes / summary.total_limit_bytes) * 100), 100);
  });

  constructor() {
    void this.loadAll();
  }

  /** Reload every tile the current role is allowed to see. */
  protected async refresh(): Promise<void> {
    this.refreshing.set(true);
    try {
      await this.loadAll();
    } finally {
      this.refreshing.set(false);
    }
  }

  private tile<T>(): WritableSignal<Tile<T>> {
    return signal<Tile<T>>({ data: null, error: null, loading: true });
  }

  /**
   * Load one tile, trapping its failure inside it. Never rejects: a tile that
   * cannot load renders an inline message and leaves its neighbours alone.
   */
  private async load<T>(tile: WritableSignal<Tile<T>>, fetch: () => Promise<T>): Promise<void> {
    tile.set({ data: null, error: null, loading: true });
    try {
      tile.set({ data: await fetch(), error: null, loading: false });
    } catch (err) {
      console.error('Dashboard tile failed to load:', err);
      tile.set({ data: null, error: mailserverErrorMessage(err), loading: false });
    }
  }

  /**
   * Each tile is backed by an endpoint the viewer may not be allowed to call, so
   * a tile is only loaded — and only rendered — when the role permits it. A
   * guest therefore sees an empty dashboard rather than a wall of 403s.
   */
  private async loadAll(): Promise<void> {
    const pending: Promise<void>[] = [];

    if (this.canManageMailboxes()) {
      pending.push(
        this.load(this.mailboxes, () => this.mailboxesService.list()),
        this.load(this.usage, () => this.mailboxesService.usage())
      );
    }

    if (this.isAdmin()) {
      pending.push(
        this.load(this.queue, () => this.mailserverService.getQueue()),
        this.load(this.fail2ban, () => this.fail2banService.getStatus()),
        this.load(this.tls, () => this.mailserverService.getTlsCertificate()),
        this.load(this.dkim, () => this.mailserverService.listDkimKeys()),
        this.load(this.services, () => this.mailserverService.listServices()),
        this.load(this.stats, () => this.mailserverService.getMailStats()),
        this.load(this.environment, () => this.mailserverService.getEnvironment()),
        this.load(this.accounts, async () => {
          const [users, groups] = await Promise.all([
            this.usersService.list(),
            this.groupsService.list(),
          ]);
          return { users, groupCount: groups.length };
        })
      );
    }

    await Promise.all(pending);
  }
}
