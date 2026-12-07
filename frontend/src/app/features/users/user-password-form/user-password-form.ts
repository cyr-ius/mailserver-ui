import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { form, FormField, required, submit } from '@angular/forms/signals';

import { User } from '../../../core/auth.models';
import { passwordPolicyError } from '../../../core/password-policy';
import { UsersService } from '../../../core/users.service';
import { FieldError } from '../../../shared/field-error/field-error';
import { PasswordPolicy } from '../../../shared/password-policy/password-policy';
import { Message, fieldMessage, msg } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { UsersPageStore } from '../users-page.store';

/** Inline form that resets the password of one local account. */
@Component({
  selector: 'app-user-password-form',
  imports: [FieldError, FormField, PasswordPolicy, TranslatePipe],
  templateUrl: './user-password-form.html',
  styleUrl: './user-password-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserPasswordForm {
  private readonly store = inject(UsersPageStore);
  private readonly usersService = inject(UsersService);

  /** Account whose password is edited. */
  readonly user = input.required<User>();
  /** Emitted when the edit is cancelled or the password was saved. */
  readonly closed = output<void>();

  protected readonly saving = signal(false);
  protected readonly formError = signal<Message | null>(null);
  protected readonly model = signal({ password: '', confirm: '' });
  protected readonly passwordForm = form(this.model, path => {
    required(path.password, fieldMessage('users.passwordRequired'));
    required(path.confirm, fieldMessage('users.confirmRequired'));
  });

  protected cancel(): void {
    this.formError.set(null);
    this.closed.emit();
  }

  protected onSubmit(): void {
    this.formError.set(null);
    this.store.successMessage.set(null);
    submit(this.passwordForm, async () => {
      const { password, confirm } = this.model();
      const policyError = passwordPolicyError(password);
      if (policyError) {
        this.formError.set(policyError);
        return;
      }
      if (password !== confirm) {
        this.formError.set(msg('users.passwordsDoNotMatch'));
        return;
      }
      const target = this.user();
      this.saving.set(true);
      try {
        await this.usersService.changePassword(target.id, password);
        this.store.successMessage.set(msg('users.passwordUpdated', { username: target.username }));
        this.closed.emit();
      } catch (err) {
        this.formError.set(this.messageFor(err));
      } finally {
        this.saving.set(false);
      }
    });
  }

  private messageFor(err: unknown): Message {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 409) {
        return msg('users.managedByIdp');
      }
      if (err.status === 422) {
        return msg('users.passwordPolicyFailed');
      }
    }
    return msg('common.unableToUpdatePassword');
  }
}
