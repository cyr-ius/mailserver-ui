import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { eventValue } from '../../shared/event-value';
import { MailboxesService } from '../../core/mailboxes.service';
import { I18nService, Message, msg } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { mailboxErrorMessage } from './mailbox-error';

/** Sieve filter of one mailbox. */
@Component({
  selector: 'app-mailbox-sieve',
  imports: [TranslatePipe],
  templateUrl: './mailbox-sieve.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailboxSieve implements OnInit {
  private readonly i18n = inject(I18nService);
  private readonly mailboxesService = inject(MailboxesService);

  readonly email = input.required<string>();
  /** Success message to show on the page; null clears it. */
  readonly notify = output<Message | null>();

  protected readonly eventValue = eventValue;

  protected readonly sieveContent = signal('');
  protected readonly sieveConfigured = signal(false);
  protected readonly sieveLoading = signal(false);
  protected readonly savingSieve = signal(false);
  protected readonly removingSieve = signal(false);
  protected readonly sieveError = signal<Message | null>(null);

  ngOnInit(): void {
    void this.loadSieve(this.email());
  }

  private async loadSieve(email: string): Promise<void> {
    this.sieveLoading.set(true);
    this.sieveContent.set('');
    this.sieveConfigured.set(false);
    try {
      const script = await this.mailboxesService.getSieveScript(email);
      this.sieveContent.set(script.content);
      this.sieveConfigured.set(script.configured);
    } catch {
      this.sieveError.set(msg('mailboxes.sieveLoadFailed'));
    } finally {
      this.sieveLoading.set(false);
    }
  }

  protected async onSaveSieve(): Promise<void> {
    const email = this.email();
    this.sieveError.set(null);
    this.notify.emit(null);
    this.savingSieve.set(true);
    try {
      const script = await this.mailboxesService.setSieveScript(email, this.sieveContent());
      this.sieveContent.set(script.content);
      this.sieveConfigured.set(script.configured);
      this.notify.emit(
        script.configured
          ? msg('mailboxes.sieveSaved', { email })
          : msg('mailboxes.sieveRemoved', { email })
      );
    } catch (err) {
      this.sieveError.set(mailboxErrorMessage(err));
    } finally {
      this.savingSieve.set(false);
    }
  }

  protected async onRemoveSieve(): Promise<void> {
    const email = this.email();
    if (!confirm(this.i18n.translate('mailboxes.confirmRemoveSieve', { email }))) {
      return;
    }
    this.sieveError.set(null);
    this.notify.emit(null);
    this.removingSieve.set(true);
    try {
      await this.mailboxesService.deleteSieveScript(email);
      this.sieveContent.set('');
      this.sieveConfigured.set(false);
      this.notify.emit(msg('mailboxes.sieveRemoved', { email }));
    } catch (err) {
      this.sieveError.set(mailboxErrorMessage(err));
    } finally {
      this.removingSieve.set(false);
    }
  }
}
