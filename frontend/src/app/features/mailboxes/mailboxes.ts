import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { form, FormField, required, submit } from '@angular/forms/signals';

import { passwordPolicyError } from '../../core/password-policy';
import { PasswordPolicy } from '../../shared/password-policy/password-policy';
import { AuthService } from '../../core/auth.service';
import { MailboxesService } from '../../core/mailboxes.service';
import { Alias, Mailbox } from '../../core/mailbox.models';
import { SortHeader } from '../../shared/sort-header/sort-header';
import { TableSearch } from '../../shared/table-search/table-search';
import { TableSort, compareNullable, compareText, matchesQuery } from '../../shared/table-sort';
import { I18nService } from '../../core/i18n/i18n.service';

const QUOTA_PATTERN = /^\d+[KMGT]$/;

type MailboxColumn = 'email' | 'domain' | 'quota';

/** Quota filter of the mailbox list. */
type QuotaFilter = 'all' | 'limited' | 'unlimited';

const QUOTA_UNITS: Record<string, number> = { K: 1, M: 1024, G: 1024 ** 2, T: 1024 ** 3 };

/** Size of a quota in KiB, so `512M` sorts below `5G`; null when unparsable or unlimited. */
function quotaSize(quota: string | null): number | null {
  const match = quota?.match(/^(\d+)([KMGT])$/);
  return match ? Number(match[1]) * QUOTA_UNITS[match[2]] : null;
}

/** Compare two mailboxes on a column, ascending. An unlimited quota sorts last. */
function compareMailboxes(column: MailboxColumn, a: Mailbox, b: Mailbox): number {
  switch (column) {
    case 'email':
      return compareText(a.email, b.email);
    case 'domain':
      return compareText(a.domain, b.domain) || compareText(a.email, b.email);
    case 'quota':
      return compareNullable(quotaSize(a.quota), quotaSize(b.quota), (x, y) => x - y);
  }
}

@Component({
  selector: 'app-mailboxes',
  imports: [PasswordPolicy, FormField, SortHeader, TableSearch],
  templateUrl: './mailboxes.html',
  styleUrl: './mailboxes.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Mailboxes {
  private readonly i18n = inject(I18nService);
  private readonly auth = inject(AuthService);
  private readonly mailboxesService = inject(MailboxesService);
  private readonly router = inject(Router);

  protected onDomainFilter(event: Event): void {
    this.domainFilter.set((event.target as HTMLSelectElement).value);
  }

  protected onQuotaFilter(event: Event): void {
    this.quotaFilter.set((event.target as HTMLSelectElement).value as QuotaFilter);
  }

  protected readonly currentUser = this.auth.user;
  protected readonly mailboxes = signal<Mailbox[]>([]);
  protected readonly query = signal('');
  protected readonly domainFilter = signal('');
  protected readonly quotaFilter = signal<QuotaFilter>('all');
  protected readonly sort = new TableSort<MailboxColumn>({
    key: 'mailboxes',
    columns: ['email', 'domain', 'quota'],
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
    return this.sort.apply(rows, compareMailboxes);
  });
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly loggingOut = signal(false);
  /** False when ENABLE_QUOTAS=0: a quota is stored but Dovecot never enforces it. */
  protected readonly quotasEnabled = signal(true);

  protected readonly successMessage = signal<string | null>(null);

  // ── Create mailbox form ─────────────────────────────────────────────────────
  protected readonly creating = signal(false);
  protected readonly createError = signal<string | null>(null);
  protected readonly createModel = signal({ email: '', password: '', confirm: '', quota: '' });
  protected readonly createForm = form(this.createModel, path => {
    required(path.email, { message: 'An email address is required' });
    required(path.password, { message: 'A password is required' });
    required(path.confirm, { message: 'Please confirm the password' });
  });

  /** Email of the mailbox whose management panel is open, or null. */
  protected readonly managingEmail = signal<string | null>(null);

  // ── Reset password ──────────────────────────────────────────────────────────
  protected readonly saving = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly pwModel = signal({ password: '', confirm: '' });
  protected readonly passwordForm = form(this.pwModel, path => {
    required(path.password, { message: 'A password is required' });
    required(path.confirm, { message: 'Please confirm the password' });
  });

  // ── Quota ───────────────────────────────────────────────────────────────────
  protected readonly quotaValue = signal('');
  protected readonly savingQuota = signal(false);
  protected readonly quotaError = signal<string | null>(null);

  // ── Aliases ─────────────────────────────────────────────────────────────────
  protected readonly aliases = signal<Alias[]>([]);
  protected readonly aliasesLoading = signal(false);
  protected readonly aliasError = signal<string | null>(null);
  protected readonly addingAlias = signal(false);
  protected readonly removingAlias = signal<string | null>(null);
  protected readonly aliasModel = signal({ alias: '' });
  protected readonly aliasForm = form(this.aliasModel, path => {
    required(path.alias, { message: 'An alias address is required' });
  });

  // ── Sieve filter ────────────────────────────────────────────────────────────
  protected readonly sieveContent = signal('');
  protected readonly sieveConfigured = signal(false);
  protected readonly sieveLoading = signal(false);
  protected readonly savingSieve = signal(false);
  protected readonly removingSieve = signal(false);
  protected readonly sieveError = signal<string | null>(null);

  /** Email of the mailbox being deleted, or null (drives the row spinner). */
  protected readonly deletingEmail = signal<string | null>(null);

  constructor() {
    void this.loadMailboxes();
    void this.loadFeatures();
  }

  private async loadMailboxes(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.mailboxes.set(await this.mailboxesService.list());
    } catch {
      this.loadError.set('Unable to load mailboxes.');
    } finally {
      this.loading.set(false);
    }
  }

  /** Read the toggles the warnings depend on; a failure just leaves them unstated. */
  private async loadFeatures(): Promise<void> {
    try {
      this.quotasEnabled.set((await this.mailboxesService.features()).quotas_enabled);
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
        this.createError.set(this.i18n.translate(policyError));
        return;
      }
      if (password !== confirm) {
        this.createError.set('Passwords do not match.');
        return;
      }
      const cleanQuota = quota.trim().toUpperCase();
      if (cleanQuota && !QUOTA_PATTERN.test(cleanQuota)) {
        this.createError.set('Quota must be a number followed by K, M, G or T (e.g. 5G).');
        return;
      }
      const address = email.trim().toLowerCase();
      this.creating.set(true);
      try {
        await this.mailboxesService.create(address, password, cleanQuota || null);
        this.successMessage.set(`Mailbox ${address} created.`);
        this.createModel.set({ email: '', password: '', confirm: '', quota: '' });
        await this.loadMailboxes();
      } catch (err) {
        this.createError.set(this.messageFor(err));
      } finally {
        this.creating.set(false);
      }
    });
  }

  // ── Manage panel ────────────────────────────────────────────────────────────

  protected async toggleManage(mailbox: Mailbox): Promise<void> {
    if (this.managingEmail() === mailbox.email) {
      this.managingEmail.set(null);
      return;
    }
    this.managingEmail.set(mailbox.email);
    this.formError.set(null);
    this.quotaError.set(null);
    this.aliasError.set(null);
    this.sieveError.set(null);
    this.successMessage.set(null);
    this.pwModel.set({ password: '', confirm: '' });
    this.aliasModel.set({ alias: '' });
    this.quotaValue.set(mailbox.quota ?? '');
    await Promise.all([this.loadAliases(mailbox.email), this.loadSieve(mailbox.email)]);
  }

  // ── Reset password ──────────────────────────────────────────────────────────

  protected onResetPassword(): void {
    this.formError.set(null);
    this.successMessage.set(null);
    submit(this.passwordForm, async () => {
      const { password, confirm } = this.pwModel();
      const email = this.managingEmail();
      if (!email) {
        return;
      }
      const policyError = passwordPolicyError(password);
      if (policyError) {
        this.formError.set(this.i18n.translate(policyError));
        return;
      }
      if (password !== confirm) {
        this.formError.set('Passwords do not match.');
        return;
      }
      this.saving.set(true);
      try {
        await this.mailboxesService.resetPassword(email, password);
        this.successMessage.set(`Password updated for ${email}.`);
        this.pwModel.set({ password: '', confirm: '' });
      } catch (err) {
        this.formError.set(this.messageFor(err));
      } finally {
        this.saving.set(false);
      }
    });
  }

  // ── Quota ───────────────────────────────────────────────────────────────────

  protected async onSaveQuota(): Promise<void> {
    const email = this.managingEmail();
    if (!email) {
      return;
    }
    const value = this.quotaValue().trim().toUpperCase();
    if (value && !QUOTA_PATTERN.test(value)) {
      this.quotaError.set('Quota must be a number followed by K, M, G or T (e.g. 5G).');
      return;
    }
    this.quotaError.set(null);
    this.successMessage.set(null);
    this.savingQuota.set(true);
    try {
      await this.mailboxesService.setQuota(email, value || null);
      this.successMessage.set(
        value ? `Quota set to ${value} for ${email}.` : `Quota cleared for ${email}.`
      );
      await this.loadMailboxes();
    } catch (err) {
      this.quotaError.set(this.messageFor(err));
    } finally {
      this.savingQuota.set(false);
    }
  }

  // ── Aliases ─────────────────────────────────────────────────────────────────

  private async loadAliases(email: string): Promise<void> {
    this.aliasesLoading.set(true);
    this.aliases.set([]);
    try {
      this.aliases.set(await this.mailboxesService.listAliases(email));
    } catch {
      this.aliasError.set('Unable to load aliases.');
    } finally {
      this.aliasesLoading.set(false);
    }
  }

  protected onAddAlias(): void {
    this.aliasError.set(null);
    submit(this.aliasForm, async () => {
      const email = this.managingEmail();
      const alias = this.aliasModel().alias.trim().toLowerCase();
      if (!email || !alias) {
        return;
      }
      this.addingAlias.set(true);
      try {
        await this.mailboxesService.addAlias(email, alias);
        this.aliasModel.set({ alias: '' });
        await this.loadAliases(email);
      } catch (err) {
        this.aliasError.set(this.messageFor(err));
      } finally {
        this.addingAlias.set(false);
      }
    });
  }

  protected async onRemoveAlias(alias: string): Promise<void> {
    const email = this.managingEmail();
    if (!email) {
      return;
    }
    this.aliasError.set(null);
    this.removingAlias.set(alias);
    try {
      await this.mailboxesService.deleteAlias(email, alias);
      await this.loadAliases(email);
    } catch (err) {
      this.aliasError.set(this.messageFor(err));
    } finally {
      this.removingAlias.set(null);
    }
  }

  // ── Sieve filter ────────────────────────────────────────────────────────────

  private async loadSieve(email: string): Promise<void> {
    this.sieveLoading.set(true);
    this.sieveContent.set('');
    this.sieveConfigured.set(false);
    try {
      const script = await this.mailboxesService.getSieveScript(email);
      this.sieveContent.set(script.content);
      this.sieveConfigured.set(script.configured);
    } catch {
      this.sieveError.set('Unable to load the Sieve filter.');
    } finally {
      this.sieveLoading.set(false);
    }
  }

  protected onSieveInput(event: Event): void {
    this.sieveContent.set((event.target as HTMLTextAreaElement).value);
  }

  protected async onSaveSieve(): Promise<void> {
    const email = this.managingEmail();
    if (!email) {
      return;
    }
    this.sieveError.set(null);
    this.successMessage.set(null);
    this.savingSieve.set(true);
    try {
      const script = await this.mailboxesService.setSieveScript(email, this.sieveContent());
      this.sieveContent.set(script.content);
      this.sieveConfigured.set(script.configured);
      this.successMessage.set(
        script.configured
          ? `Sieve filter saved for ${email}. Restart the mailserver to apply it.`
          : `Sieve filter removed for ${email}.`
      );
    } catch (err) {
      this.sieveError.set(this.messageFor(err));
    } finally {
      this.savingSieve.set(false);
    }
  }

  protected async onRemoveSieve(): Promise<void> {
    const email = this.managingEmail();
    if (!email || !confirm(`Remove the Sieve filter of ${email}?`)) {
      return;
    }
    this.sieveError.set(null);
    this.successMessage.set(null);
    this.removingSieve.set(true);
    try {
      await this.mailboxesService.deleteSieveScript(email);
      this.sieveContent.set('');
      this.sieveConfigured.set(false);
      this.successMessage.set(`Sieve filter removed for ${email}.`);
    } catch (err) {
      this.sieveError.set(this.messageFor(err));
    } finally {
      this.removingSieve.set(false);
    }
  }

  // ── Delete ──────────────────────────────────────────────────────────────────

  protected async onDelete(mailbox: Mailbox): Promise<void> {
    if (!confirm(`Delete mailbox ${mailbox.email}? The stored mail is left on disk.`)) {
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
      this.successMessage.set(`Mailbox ${mailbox.email} deleted.`);
      await this.loadMailboxes();
    } catch (err) {
      this.loadError.set(this.messageFor(err));
    } finally {
      this.deletingEmail.set(null);
    }
  }

  // ── Misc ────────────────────────────────────────────────────────────────────

  protected onQuotaInput(event: Event): void {
    this.quotaValue.set((event.target as HTMLInputElement).value);
  }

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
      if (err.status === 409) {
        return 'This address is already in use (mailbox or alias).';
      }
      if (err.status === 404) {
        return 'This mailbox or alias no longer exists.';
      }
      if (err.status === 400) {
        return 'Invalid request. Check the address and the mailserver config volume.';
      }
      if (err.status === 422) {
        return 'Invalid input. Check the email, password (min 8 chars) and quota format.';
      }
    }
    return 'Something went wrong. Please try again.';
  }
}
