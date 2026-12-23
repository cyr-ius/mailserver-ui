import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { form, FormField, required, submit } from '@angular/forms/signals';

import { AuthService } from '../../core/auth.service';
import { Message, fieldMessage, msg, serverDetail } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { passwordPolicyError } from '../../core/password-policy';
import { UsersService } from '../../core/users.service';
import { FieldError } from '../../shared/field-error/field-error';
import { PasswordPolicy } from '../../shared/password-policy/password-policy';

/** Password rotation card of the profile page. */
@Component({
  selector: 'app-profile-password',
  imports: [TranslatePipe, PasswordPolicy, FormField, FieldError],
  templateUrl: './profile-password.html',
  styleUrl: './profile-password.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePassword {
  private readonly usersService = inject(UsersService);
  private readonly auth = inject(AuthService);

  /** The form is useless for accounts whose credentials live in the IdP. */
  readonly isLocalAccount = input.required<boolean>();

  /** Set after a password reset done by someone else. */
  protected readonly mustChangePassword = this.auth.mustChangePassword;

  protected readonly saving = signal(false);
  protected readonly formError = signal<Message | null>(null);
  protected readonly successMessage = signal<Message | null>(null);

  protected readonly model = signal({ current: '', password: '', confirm: '' });
  protected readonly passwordForm = form(this.model, path => {
    required(path.current, fieldMessage('profile.currentRequired'));
    required(path.password, fieldMessage('profile.newRequired'));
    required(path.confirm, fieldMessage('profile.confirmRequired'));
  });

  protected onSubmit(): void {
    this.formError.set(null);
    this.successMessage.set(null);
    submit(this.passwordForm, async () => {
      const { current, password, confirm } = this.model();
      const policyError = passwordPolicyError(password);
      if (policyError) {
        this.formError.set(policyError);
        return;
      }
      if (password !== confirm) {
        this.formError.set(msg('profile.passwordsMismatch'));
        return;
      }
      this.saving.set(true);
      try {
        await this.usersService.changeOwnPassword(current, password);
        // Clears the forced change, which unlocks the rest of the application.
        await this.auth.refreshSession();
        this.successMessage.set(msg('profile.passwordUpdated'));
        this.passwordForm().reset({ current: '', password: '', confirm: '' });
      } catch (err) {
        this.formError.set(this.messageFor(err));
      } finally {
        this.saving.set(false);
      }
    });
  }

  private messageFor(err: unknown): Message {
    if (err instanceof HttpErrorResponse) {
      const detail: unknown = err.error?.detail;
      if (typeof detail === 'string' && detail) {
        return serverDetail(detail);
      }
      if (err.status === 422) {
        return msg('profile.policyFailed');
      }
    }
    return msg('profile.updateFailed');
  }
}
