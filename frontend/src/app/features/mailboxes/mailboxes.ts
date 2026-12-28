import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { form, FormField, required, submit } from '@angular/forms/signals';

import { passwordPolicyError } from '../../core/password-policy';
import { PasswordPolicy } from '../../shared/password-policy/password-policy';
import { AuthService } from '../../core/auth.service';
import { MailboxesService } from '../../core/mailboxes.service';
import { Mailbox, MailboxUsage } from '../../core/mailbox.models';
import { SortHeader } from '../../shared/sort-header/sort-header';
import { FieldError } from '../../shared/field-error/field-error';
import { formatBytes } from '../../shared/format';
import { eventValue } from '../../shared/event-value';
import { TableSearch } from '../../shared/table-search/table-search';
import { TableSort, compareNullable, compareText, matchesQuery } from '../../shared/table-sort';
import { I18nService, Message, fieldMessage, msg } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { QUOTA_PATTERN, mailboxErrorMessage } from './mailbox-error';
import { MailboxPanel } from './mailbox-panel';

type MailboxColumn = 'email' | 'size' | 'quota';

/** The visible mailboxes of one domain: a section of the table. */
interface DomainGroup {
  readonly domain: string;
  readonly mailboxes: Mailbox[];
}

/** Quota filter of the mailbox list. */
type QuotaFilter = 'all' | 'limited' | 'unlimited';

const QUOTA_UNITS: Record<string, number> = { K: 1, M: 1024, G: 1024 ** 2, T: 1024 ** 3 };

/** Size of a quota in KiB, so `512M` sorts below `5G`; null when unparsable or unlimited. */
function quotaSize(quota: string | null): number | null {
  const match = quota?.match(/^(\d+)([KMGT])$/);
  return match ? Number(match[1]) * QUOTA_UNITS[match[2]] : null;
}

/** Compare two mailboxes on a column, ascending. An unlimited quota, an unknown size sort last. */
function compareMailboxes(
  usage: ReadonlyMap<string, MailboxUsage>,
  column: MailboxColumn,
  a: Mailbox,
  b: Mailbox
): number {
  switch (column) {
    case 'email':
      return compareText(a.email, b.email);
    case 'size':
      return compareNullable(
        usage.get(a.email)?.used_bytes,
        usage.get(b.email)?.used_bytes,
        (x, y) => x - y
      );
    case 'quota':
      return compareNullable(quotaSize(a.quota), quotaSize(b.quota), (x, y) => x - y);
  }
}

@Component({
  selector: 'app-mailboxes',
  imports: [
    TranslatePipe,
    PasswordPolicy,
    FormField,
    FieldError,
    SortHeader,
    TableSearch,
    MailboxPanel,
  ],
  templateUrl: './mailboxes.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Mailboxes {
  private readonly i18n = inject(I18nService);
  private readonly auth = inject(AuthService);
  private readonly mailboxesService = inject(MailboxesService);
  private readonly router = inject(Router);

  protected readonly eventValue = eventValue;
  protected readonly formatBytes = formatBytes;

  protected onQuotaFilter(event: Event): void {
    this.quotaFilter.set(eventValue(event) as QuotaFilter);
  }

  protected readonly currentUser = this.auth.user;
  protected readonly mailboxes = signal<Mailbox[]>([]);
  /** What each mailbox stores, by email; empty until Dovecot answered. */
  protected readonly usage = signal<ReadonlyMap<string, MailboxUsage>>(new Map());
  protected readonly usageLoading = signal(false);
  protected readonly query = signal('');
  protected readonly domainFilter = signal('');
  protected readonly quotaFilter = signal<QuotaFilter>('all');
  protected readonly sort = new TableSort<MailboxColumn>({
    key: 'mailboxes',
    columns: ['email', 'size', 'quota'],
    column: 'email',
  });
  protected readonly domains = computed(() =>
    [...new Set(this.mailboxes().map(m => m.domain))].sort(compareText)
  );
  protected readonly visibleMailboxes = computed(() => {
    const domain = this.domainFilter();
    const quota = this.quotaFilter();
    const rows = this.mailboxes().filter(
      m =>
        (!domain || m.domain === domain) &&
        (quota === 'all' || (quota === 'limited') === (m.quota !== null)) &&
        matchesQuery(this.query(), m.email, m.quota)
    );
    const usage = this.usage();
    return this.sort.apply(rows, (column, a, b) => compareMailboxes(usage, column, a, b));
  });
  /** Visible mailboxes by domain; the table sort applies inside each domain. */
  protected readonly groups = computed<DomainGroup[]>(() => {
    const rows = this.visibleMailboxes();
    return this.domains()
      .map(domain => ({ domain, mailboxes: rows.filter(m => m.domain === domain) }))
      .filter(group => group.mailboxes.length > 0);
  });
  private readonly collapsedDomains = signal<ReadonlySet<string>>(new Set());
  /** A search or a domain filter opens every section, so no match stays hidden. */
  protected readonly forceExpanded = computed(
    () => this.query().trim() !== '' || this.domainFilter() !== ''
  );
  protected readonly loading = signal(true);
  protected readonly loadError = signal<Message | null>(null);
  protected readonly loggingOut = signal(false);
  /** False when ENABLE_QUOTAS=0: a quota is stored but Dovecot never enforces it. */
  protected readonly quotasEnabled = signal(true);

  private readonly contentAllowed = signal(false);
  /** Reading the messages is for administrators, when MAILBOX_CONTENT_ENABLED is set. */
  protected readonly contentEnabled = computed(() => this.contentAllowed() && this.auth.isAdmin());

  protected readonly successMessage = signal<Message | null>(null);

  // ── Create mailbox form ─────────────────────────────────────────────────────
  protected readonly creating = signal(false);
  protected readonly createError = signal<Message | null>(null);
  protected readonly createModel = signal({ email: '', password: '', confirm: '', quota: '' });
  protected readonly createForm = form(this.createModel, path => {
    required(path.email, fieldMessage('mailboxes.emailRequired'));
    required(path.password, fieldMessage('mailboxes.passwordRequired'));
    required(path.confirm, fieldMessage('mailboxes.confirmRequired'));
  });

  /** Email of the mailbox whose management panel is open, or null. */
  protected readonly managingEmail = signal<string | null>(null);

  /** Email of the mailbox being deleted, or null (drives the row spinner). */
  protected readonly deletingEmail = signal<string | null>(null);

  constructor() {
    void this.loadMailboxes();
    void this.loadFeatures();
  }

  protected async loadMailboxes(): Promise<void> {
    // Only the first load swaps the table for a spinner. A refresh after a
    // change keeps the rows (tracked by email), so an open management panel and
    // what is typed in it survive.
    this.loading.set(this.mailboxes().length === 0);
    this.loadError.set(null);
    void this.loadUsage();
    try {
      this.mailboxes.set(await this.mailboxesService.list());
    } catch {
      this.loadError.set(msg('mailboxes.loadFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  /** Read the sizes apart: Dovecot is slower than the list, which must not wait for it. */
  private async loadUsage(): Promise<void> {
    this.usageLoading.set(true);
    try {
      const { mailboxes } = await this.mailboxesService.usage();
      this.usage.set(new Map(mailboxes.map(usage => [usage.email, usage])));
    } catch {
      this.usage.set(new Map());
    } finally {
      this.usageLoading.set(false);
    }
  }

  /** Read the toggles the warnings depend on; a failure just leaves them unstated. */
  private async loadFeatures(): Promise<void> {
    try {
      const features = await this.mailboxesService.features();
      this.quotasEnabled.set(features.quotas_enabled);
      this.contentAllowed.set(features.content_enabled);
    } catch {
      this.quotasEnabled.set(true);
    }
  }

  // ── Create ──────────────────────────────────────────────────────────────────

  protected onCreate(): void {
    this.createError.set(null);
    this.successMessage.set(null);
    submit(this.createForm, async () => {
      const { email, password, confirm, quota } = this.createModel();
      const policyError = passwordPolicyError(password);
      if (policyError) {
        this.createError.set(policyError);
        return;
      }
      if (password !== confirm) {
        this.createError.set(msg('mailboxes.passwordsMismatch'));
        return;
      }
      const cleanQuota = quota.trim().toUpperCase();
      if (cleanQuota && !QUOTA_PATTERN.test(cleanQuota)) {
        this.createError.set(msg('mailboxes.quotaFormat'));
        return;
      }
      const address = email.trim().toLowerCase();
      this.creating.set(true);
      try {
        await this.mailboxesService.create(address, password, cleanQuota || null);
        this.successMessage.set(msg('mailboxes.mailboxCreated', { email: address }));
        this.createForm().reset({ email: '', password: '', confirm: '', quota: '' });
        // Open the domain sections, so the new mailbox is in sight.
        this.collapsedDomains.set(new Set());
        await this.loadMailboxes();
      } catch (err) {
        this.createError.set(mailboxErrorMessage(err));
      } finally {
        this.creating.set(false);
      }
    });
  }

  // ── Domain sections ─────────────────────────────────────────────────────────

  protected isExpanded(domain: string): boolean {
    return this.forceExpanded() || !this.collapsedDomains().has(domain);
  }

  protected toggleDomain(domain: string): void {
    this.collapsedDomains.update(collapsed => {
      const next = new Set(collapsed);
      if (!next.delete(domain)) {
        next.add(domain);
      }
      return next;
    });
  }

  // ── Manage panel ────────────────────────────────────────────────────────────

  protected toggleManage(mailbox: Mailbox): void {
    if (this.managingEmail() === mailbox.email) {
      this.managingEmail.set(null);
      return;
    }
    this.managingEmail.set(mailbox.email);
    this.successMessage.set(null);
  }

  // ── Delete ──────────────────────────────────────────────────────────────────

  protected async onDelete(mailbox: Mailbox): Promise<void> {
    if (!confirm(this.i18n.translate('mailboxes.confirmDelete', { email: mailbox.email }))) {
      return;
    }
    this.successMessage.set(null);
    this.loadError.set(null);
    this.deletingEmail.set(mailbox.email);
    try {
      await this.mailboxesService.delete(mailbox.email);
      if (this.managingEmail() === mailbox.email) {
        this.managingEmail.set(null);
      }
      this.successMessage.set(msg('mailboxes.mailboxDeleted', { email: mailbox.email }));
      await this.loadMailboxes();
    } catch (err) {
      this.loadError.set(mailboxErrorMessage(err));
    } finally {
      this.deletingEmail.set(null);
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
}
