import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';

import { FieldError } from '../../shared/field-error/field-error';
import { MailboxesService } from '../../core/mailboxes.service';
import { Alias } from '../../core/mailbox.models';
import { Message, fieldMessage, msg } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { mailboxErrorMessage } from './mailbox-error';

/** Aliases of one mailbox: list, removal and addition. */
@Component({
  selector: 'app-mailbox-aliases',
  imports: [TranslatePipe, FormField, FieldError],
  templateUrl: './mailbox-aliases.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailboxAliases implements OnInit {
  private readonly mailboxesService = inject(MailboxesService);

  readonly email = input.required<string>();
  /** Domain given to an alias typed without one. */
  protected readonly domain = computed(() => this.email().slice(this.email().lastIndexOf('@') + 1));

  protected readonly aliases = signal<Alias[]>([]);
  protected readonly aliasesLoading = signal(false);
  protected readonly aliasError = signal<Message | null>(null);
  protected readonly addingAlias = signal(false);
  protected readonly removingAlias = signal<string | null>(null);
  protected readonly aliasModel = signal({ alias: '' });
  protected readonly aliasForm = form(this.aliasModel, path => {
    required(path.alias, fieldMessage('mailboxes.aliasRequired'));
  });

  ngOnInit(): void {
    void this.loadAliases(this.email());
  }

  private async loadAliases(email: string): Promise<void> {
    this.aliasesLoading.set(true);
    this.aliases.set([]);
    try {
      this.aliases.set(await this.mailboxesService.listAliases(email));
    } catch {
      this.aliasError.set(msg('mailboxes.aliasesLoadFailed'));
    } finally {
      this.aliasesLoading.set(false);
    }
  }

  protected onAddAlias(): void {
    this.aliasError.set(null);
    submit(this.aliasForm, async () => {
      const email = this.email();
      const typed = this.aliasModel().alias.trim().toLowerCase();
      if (!typed) {
        return;
      }
      const alias = typed.includes('@') ? typed : `${typed}@${this.domain()}`;
      this.addingAlias.set(true);
      try {
        await this.mailboxesService.addAlias(email, alias);
        this.aliasForm().reset({ alias: '' });
        await this.loadAliases(email);
      } catch (err) {
        this.aliasError.set(mailboxErrorMessage(err));
      } finally {
        this.addingAlias.set(false);
      }
    });
  }

  protected async onRemoveAlias(alias: string): Promise<void> {
    const email = this.email();
    this.aliasError.set(null);
    this.removingAlias.set(alias);
    try {
      await this.mailboxesService.deleteAlias(email, alias);
      await this.loadAliases(email);
    } catch (err) {
      this.aliasError.set(mailboxErrorMessage(err));
    } finally {
      this.removingAlias.set(null);
    }
  }
}
