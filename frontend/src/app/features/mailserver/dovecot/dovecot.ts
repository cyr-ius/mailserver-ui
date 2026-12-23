import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';

import { I18nService, Message, fieldMessage, msg } from '../../../core/i18n/i18n.service';
import { MailserverService } from '../../../core/mailserver.service';
import { DovecotMaster } from '../../../core/mailserver.models';
import { mailserverErrorMessage } from '../../../shared/mailserver-error';
import { SortHeader } from '../../../shared/sort-header/sort-header';
import { TableSearch } from '../../../shared/table-search/table-search';
import { TableSort, compareText, matchesQuery } from '../../../shared/table-sort';
import { FieldError } from '../../../shared/field-error/field-error';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/** Dovecot master accounts and the raw dovecot.cf override. */
@Component({
  selector: 'app-mailserver-dovecot',
  imports: [FieldError, FormField, SortHeader, TableSearch, TranslatePipe],
  templateUrl: './dovecot.html',
  styleUrl: './dovecot.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dovecot {
  private readonly mailserver = inject(MailserverService);
  private readonly i18n = inject(I18nService);

  protected readonly masters = signal<DovecotMaster[]>([]);
  protected readonly masterQuery = signal('');
  protected readonly masterSort = new TableSort<'name'>({
    key: 'dovecot-masters',
    columns: ['name'],
    column: 'name',
  });
  /** A master account has a name only: there is nothing to filter on but the search. */
  protected readonly visibleMasters = computed(() =>
    this.masterSort.apply(
      this.masters().filter(m => matchesQuery(this.masterQuery(), m.name)),
      (_, a, b) => compareText(a.name, b.name)
    )
  );
  protected readonly config = signal('');
  protected readonly loading = signal(false);
  protected readonly error = signal<Message | null>(null);
  protected readonly success = signal<Message | null>(null);
  protected readonly creatingMaster = signal(false);
  protected readonly deletingMaster = signal<string | null>(null);
  protected readonly savingConfig = signal(false);

  protected readonly masterModel = signal({ name: '', password: '' });
  protected readonly masterForm = form(this.masterModel, path => {
    required(path.name, fieldMessage('dovecot.nameRequired'));
    required(path.password, fieldMessage('dovecot.passwordRequired'));
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [masters, config] = await Promise.all([
        this.mailserver.listDovecotMasters(),
        this.mailserver.getDovecotConfig(),
      ]);
      this.masters.set(masters);
      this.config.set(config.content);
    } catch {
      this.error.set(msg('dovecot.unableToLoad'));
    } finally {
      this.loading.set(false);
    }
  }

  protected onCreateMaster(): void {
    this.error.set(null);
    this.success.set(null);
    submit(this.masterForm, async () => {
      const value = this.masterModel();
      const name = value.name.trim().toLowerCase();
      if (name.includes('@')) {
        this.error.set(msg('dovecot.nameWithAt'));
        return;
      }
      this.creatingMaster.set(true);
      try {
        await this.mailserver.createDovecotMaster({ name, password: value.password });
        this.success.set(msg('dovecot.created', { name }));
        this.masterForm().reset({ name: '', password: '' });
        await this.load();
      } catch (err) {
        this.error.set(mailserverErrorMessage(err));
      } finally {
        this.creatingMaster.set(false);
      }
    });
  }

  protected async onDeleteMaster(master: DovecotMaster): Promise<void> {
    if (!confirm(this.i18n.translate('dovecot.confirmDelete', { name: master.name }))) {
      return;
    }
    this.error.set(null);
    this.success.set(null);
    this.deletingMaster.set(master.name);
    try {
      await this.mailserver.deleteDovecotMaster(master.name);
      this.success.set(msg('dovecot.deleted', { name: master.name }));
      await this.load();
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.deletingMaster.set(null);
    }
  }

  protected onConfig(event: Event): void {
    this.config.set((event.target as HTMLTextAreaElement).value);
  }

  protected async onSaveConfig(): Promise<void> {
    this.error.set(null);
    this.success.set(null);
    this.savingConfig.set(true);
    try {
      const config = await this.mailserver.setDovecotConfig(this.config());
      this.config.set(config.content);
      this.success.set(msg('dovecot.configSaved'));
    } catch (err) {
      this.error.set(mailserverErrorMessage(err));
    } finally {
      this.savingConfig.set(false);
    }
  }
}
