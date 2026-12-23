import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';

import { I18nService, Message, fieldMessage, msg } from '../../../core/i18n/i18n.service';
import { FieldError } from '../../../shared/field-error/field-error';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { MailserverService } from '../../../core/mailserver.service';
import { Restriction, RestrictionKind } from '../../../core/mailserver.models';
import { mailserverErrorMessage } from '../../../shared/mailserver-error';
import { SortHeader } from '../../../shared/sort-header/sort-header';
import { TableSearch } from '../../../shared/table-search/table-search';
import { TableSort, compareText, matchesQuery } from '../../../shared/table-sort';

/** Whether a restriction targets a whole domain ("@example.com") or one address. */
type ScopeFilter = '' | 'domain' | 'address';

/** Addresses and domains blocked from sending or receiving mail. */
@Component({
  selector: 'app-mailserver-restrictions',
  imports: [FieldError, FormField, SortHeader, TableSearch, TranslatePipe],
  templateUrl: './restrictions.html',
  styleUrl: './restrictions.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Restrictions {
  private readonly mailserver = inject(MailserverService);
  private readonly i18n = inject(I18nService);

  protected readonly kind = signal<RestrictionKind>('send');
  protected readonly restrictions = signal<Restriction[]>([]);
  protected readonly query = signal('');
  protected readonly scopeFilter = signal<ScopeFilter>('');
  protected readonly sort = new TableSort<'address'>({
    key: 'restrictions',
    columns: ['address'],
    column: 'address',
  });
  protected readonly visibleRestrictions = computed(() => {
    const scope = this.scopeFilter();
    const rows = this.restrictions().filter(
      r =>
        (!scope || r.address.startsWith('@') === (scope === 'domain')) &&
        matchesQuery(this.query(), r.address)
    );
    return this.sort.apply(rows, (_, a, b) => compareText(a.address, b.address));
  });
  protected readonly loading = signal(false);
  protected readonly error = signal<Message | null>(null);
  protected readonly success = signal<Message | null>(null);
  protected readonly adding = signal(false);
  protected readonly deleting = signal<string | null>(null);

  protected readonly restrictionModel = signal({ address: '' });
  protected readonly restrictionForm = form(this.restrictionModel, path => {
    required(path.address, fieldMessage('restrictions.addressRequired'));
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.restrictions.set(await this.mailserver.listRestrictions(this.kind()));
    } catch {
      this.error.set(msg('restrictions.loadError'));
    } finally {
      this.loading.set(false);
    }
  }

  protected setKind(kind: RestrictionKind): void {
    if (this.kind() === kind) {
      return;
    }
    this.kind.set(kind);
    this.success.set(null);
    void this.load();
  }

  protected onAdd(): void {
    this.error.set(null);
    this.success.set(null);
    submit(this.restrictionForm, async () => {
      const address = this.restrictionModel().address.trim().toLowerCase();
      if (!address.includes('@')) {
        this.error.set(msg('restrictions.invalidTarget'));
        return;
      }
      this.adding.set(true);
      try {
        await this.mailserver.addRestriction(this.kind(), address);
        this.success.set(msg('restrictions.added', { address }));
        this.restrictionForm().reset({ address: '' });
        await this.load();
      } catch (err) {
        this.error.set(mailserverErrorMessage(err));
      } finally {
        this.adding.set(false);
      }
    });
  }

  protected async onDelete(restriction: Restriction): Promise<void> {
    const confirmKey =
      restriction.kind === 'send'
        ? 'restrictions.confirmRemoveSend'
        : 'restrictions.confirmRemoveReceive';
    if (!confirm(this.i18n.translate(confirmKey, { address: restriction.address }))) {
      return;
    }
    this.error.set(null);
    this.success.set(null);
    this.deleting.set(restriction.address);
    try {
      await this.mailserver.deleteRestriction(restriction.kind, restriction.address);
      this.success.set(msg('restrictions.removed', { address: restriction.address }));
      await this.load();
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.deleting.set(null);
    }
  }

  protected onScopeFilter(event: Event): void {
    this.scopeFilter.set((event.target as HTMLSelectElement).value as ScopeFilter);
  }
}
