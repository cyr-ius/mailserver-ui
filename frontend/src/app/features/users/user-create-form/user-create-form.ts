import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';

import { passwordPolicyError } from '../../../core/password-policy';
import { UsersService } from '../../../core/users.service';
import { FieldError } from '../../../shared/field-error/field-error';
import { PasswordPolicy } from '../../../shared/password-policy/password-policy';
import { Message, fieldMessage, msg } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { UsersPageStore, apiErrorFor } from '../users-page.store';

/** Card that creates a local account; closes itself once the account exists or on cancel. */
@Component({
  selector: 'app-user-create-form',
  imports: [FieldError, FormField, PasswordPolicy, TranslatePipe],
  templateUrl: './user-create-form.html',
  styleUrl: './user-create-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserCreateForm {
  private readonly store = inject(UsersPageStore);
  private readonly usersService = inject(UsersService);

  /** Emitted when the form is cancelled or the account was created. */
  readonly closed = output<void>();

  protected readonly creatingUser = signal(false);
  protected readonly userCreationError = signal<Message | null>(null);
  protected readonly userModel = signal({
    username: '',
    display_name: '',
    password: '',
    confirm: '',
  });
  protected readonly userForm = form(this.userModel, path => {
    required(path.username, fieldMessage('users.usernameRequired'));
    required(path.password, fieldMessage('users.passwordRequired'));
    required(path.confirm, fieldMessage('users.confirmRequired'));
  });
  private readonly usernameInput = viewChild<ElementRef<HTMLInputElement>>('usernameInput');

  constructor() {
    effect(() => this.usernameInput()?.nativeElement.focus());
  }

  protected async createUser(): Promise<void> {
    this.userCreationError.set(null);
    this.store.successMessage.set(null);
    submit(this.userForm, async () => {
      const { username, display_name, password, confirm } = this.userModel();
      const policyError = passwordPolicyError(password);
      if (policyError) {
        this.userCreationError.set(policyError);
        return;
      }
      if (password !== confirm) {
        this.userCreationError.set(msg('users.passwordsDoNotMatch'));
        return;
      }
      this.creatingUser.set(true);
      try {
        await this.usersService.create(username, display_name, password);
        this.store.successMessage.set(msg('users.userCreated', { username }));
        this.cancel();
        await this.store.loadUsers();
      } catch (err) {
        this.userCreationError.set(apiErrorFor(err, msg('users.createUserFailed')));
      } finally {
        this.creatingUser.set(false);
      }
    });
  }

  protected cancel(): void {
    this.userForm().reset({ username: '', display_name: '', password: '', confirm: '' });
    this.userCreationError.set(null);
    this.closed.emit();
  }
}
