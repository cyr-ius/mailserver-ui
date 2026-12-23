import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';

import { passwordPolicyError } from '../../core/password-policy';
import { PasswordPolicy } from '../../shared/password-policy/password-policy';
import { FieldError } from '../../shared/field-error/field-error';
import { eventValue } from '../../shared/event-value';
import { MailboxesService } from '../../core/mailboxes.service';
import { Message, fieldMessage, msg } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { QUOTA_PATTERN, mailboxErrorMessage } from './mailbox-error';

/** Password reset and quota of one mailbox, inside its management panel. */
@Component({
  selector: 'app-mailbox-credentials',
  imports: [TranslatePipe, PasswordPolicy, FormField, FieldError],
  templateUrl: './mailbox-credentials.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailboxCredentials {
  private readonly mailboxesService = inject(MailboxesService);

  readonly email = input.required<string>();
  /** Current quota of the mailbox, null when unlimited. */
  readonly quota = input<string | null>(null);
  /** Success message to show on the page; null clears it. */
  readonly notify = output<Message | null>();
  /** Emitted when the quota was stored, so the list reloads. */
  readonly quotaSaved = output<void>();

  protected readonly eventValue = eventValue;

  protected readonly saving = signal(false);
  protected readonly formError = signal<Message | null>(null);
  protected readonly pwModel = signal({ password: '', confirm: '' });
  protected readonly passwordForm = form(this.pwModel, path => {
    required(path.password, fieldMessage('mailboxes.passwordRequired'));
    required(path.confirm, fieldMessage('mailboxes.confirmRequired'));
  });

  protected readonly quotaValue = signal<string | null>(null);
  protected readonly savingQuota = signal(false);
  protected readonly quotaError = signal<Message | null>(null);

  protected quotaText(): string {
    return this.quotaValue() ?? this.quota() ?? '';
  }

  protected onResetPassword(): void {
    this.formError.set(null);
    this.notify.emit(null);
    submit(this.passwordForm, async () => {
      const { password, confirm } = this.pwModel();
      const email = this.email();
      const policyError = passwordPolicyError(password);
      if (policyError) {
        this.formError.set(policyError);
        return;
      }
      if (password !== confirm) {
        this.formError.set(msg('mailboxes.passwordsMismatch'));
        return;
      }
      this.saving.set(true);
      try {
        await this.mailboxesService.resetPassword(email, password);
        this.notify.emit(msg('mailboxes.passwordUpdated', { email }));
        this.passwordForm().reset({ password: '', confirm: '' });
      } catch (err) {
        this.formError.set(mailboxErrorMessage(err));
      } finally {
        this.saving.set(false);
      }
    });
  }

  protected async onSaveQuota(): Promise<void> {
    const email = this.email();
    const value = this.quotaText().trim().toUpperCase();
    if (value && !QUOTA_PATTERN.test(value)) {
      this.quotaError.set(msg('mailboxes.quotaFormat'));
      return;
    }
    this.quotaError.set(null);
    this.notify.emit(null);
    this.savingQuota.set(true);
    try {
      await this.mailboxesService.setQuota(email, value || null);
      this.notify.emit(
        value
          ? msg('mailboxes.quotaSet', { quota: value, email })
          : msg('mailboxes.quotaCleared', { email })
      );
      this.quotaSaved.emit();
    } catch (err) {
      this.quotaError.set(mailboxErrorMessage(err));
    } finally {
      this.savingQuota.set(false);
    }
  }
}
