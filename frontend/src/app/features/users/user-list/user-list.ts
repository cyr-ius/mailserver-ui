import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { form, FormField, required, submit } from '@angular/forms/signals';

import { ROLES, Role, User, roleLabel } from '../../../core/auth.models';
import { AuthService } from '../../../core/auth.service';
import { passwordPolicyError } from '../../../core/password-policy';
import { UsersService } from '../../../core/users.service';
import { PasswordPolicy } from '../../../shared/password-policy/password-policy';
import { SortHeader } from '../../../shared/sort-header/sort-header';
import { TableSearch } from '../../../shared/table-search/table-search';
import { TableSort, compareDates, compareText, matchesQuery } from '../../../shared/table-sort';
import { UsersPageStore, apiErrorFor, roleBadge } from '../users-page.store';
import { I18nService, Message, fieldMessage, msg } from '../../../core/i18n/i18n.service';
import { LocalDatePipe, TranslatePipe } from '../../../core/i18n/translate.pipe';

type UserColumn = 'username' | 'display_name' | 'role' | 'provider' | 'status' | 'last_login';

/** Compare two users on a column, ascending. Roles sort by privilege, a missing login last. */
function compareUsers(column: UserColumn, a: User, b: User): number {
  switch (column) {
    case 'username':
      return compareText(a.username, b.username);
    case 'display_name':
      return compareText(a.display_name, b.display_name);
    case 'role':
      return ROLES.indexOf(a.effective_role) - ROLES.indexOf(b.effective_role);
    case 'provider':
      return compareText(a.provider, b.provider);
    case 'status':
      return Number(b.is_active) - Number(a.is_active);
    case 'last_login':
      return compareDates(a.last_login_at, b.last_login_at);
  }
}

/** "Users" tab: the account list, local account creation and password resets. */
@Component({
  selector: 'app-user-list',
  imports: [PasswordPolicy, FormField, LocalDatePipe, SortHeader, TableSearch, TranslatePipe],
  templateUrl: './user-list.html',
  styleUrl: './user-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserList {
  private readonly i18n = inject(I18nService);
  private readonly store = inject(UsersPageStore);
  private readonly usersService = inject(UsersService);

  protected readonly currentUser = inject(AuthService).user;
  protected readonly users = this.store.users;
  protected readonly roleOptions = [...ROLES].reverse();
  protected readonly roleLabel = roleLabel;
  protected readonly roleBadge = roleBadge;

  // ── Filters and sort ────────────────────────────────────────────────────────
  protected readonly userQuery = signal('');
  protected readonly userRoleFilter = signal<Role | ''>('');
  protected readonly userProviderFilter = signal('');
  protected readonly userStatusFilter = signal<'' | 'active' | 'inactive'>('');
  protected readonly userSort = new TableSort<UserColumn>({
    key: 'users',
    columns: ['username', 'display_name', 'role', 'provider', 'status', 'last_login'],
    column: 'username',
  });
  protected readonly visibleUsers = computed(() => {
    const role = this.userRoleFilter();
    const provider = this.userProviderFilter();
    const status = this.userStatusFilter();
    const rows = this.users().filter(
      u =>
        (!role || u.effective_role === role) &&
        (!provider || u.provider === provider) &&
        (!status || u.is_active === (status === 'active')) &&
        matchesQuery(this.userQuery(), u.username, u.display_name)
    );
    return this.userSort.apply(rows, compareUsers);
  });

  // ── Local account creation ──────────────────────────────────────────────────
  protected readonly showUserForm = signal(false);
  protected readonly creatingUser = signal(false);
  protected readonly userCreationError = signal<Message | null>(null);
  protected readonly deletingUserId = signal<number | null>(null);
  protected readonly togglingUserId = signal<number | null>(null);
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

  // ── Password reset ──────────────────────────────────────────────────────────
  /** Id of the local user whose password is being edited, or null. */
  protected readonly editingId = signal<number | null>(null);
  protected readonly saving = signal(false);
  protected readonly formError = signal<Message | null>(null);
  protected readonly model = signal({ password: '', confirm: '' });
  protected readonly passwordForm = form(this.model, path => {
    required(path.password, fieldMessage('users.passwordRequired'));
    required(path.confirm, fieldMessage('users.confirmRequired'));
  });
  protected readonly editingUser = computed(
    () => this.users().find(u => u.id === this.editingId()) ?? null
  );

  constructor() {
    effect(() => this.usernameInput()?.nativeElement.focus());
  }

  /** Value of the `<select>` that raised a change event. */
  protected selectValue(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }

  protected onUserRoleFilter(event: Event): void {
    this.userRoleFilter.set(this.selectValue(event) as Role | '');
  }

  protected onUserStatusFilter(event: Event): void {
    this.userStatusFilter.set(this.selectValue(event) as '' | 'active' | 'inactive');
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
        this.cancelCreateUser();
        await this.store.loadUsers();
      } catch (err) {
        this.userCreationError.set(apiErrorFor(err, msg('users.createUserFailed')));
      } finally {
        this.creatingUser.set(false);
      }
    });
  }

  protected startCreateUser(): void {
    this.userCreationError.set(null);
    this.store.successMessage.set(null);
    this.showUserForm.set(true);
  }

  protected cancelCreateUser(): void {
    this.showUserForm.set(false);
    this.userCreationError.set(null);
    this.userModel.set({ username: '', display_name: '', password: '', confirm: '' });
  }

  protected async deleteUser(user: User): Promise<void> {
    if (!confirm(this.i18n.translate('users.confirmDeleteUser', { username: user.username }))) {
      return;
    }
    this.store.clearMessages();
    this.deletingUserId.set(user.id);
    try {
      await this.usersService.delete(user.id);
      this.store.successMessage.set(msg('users.userDeleted', { username: user.username }));
      if (this.editingId() === user.id) {
        this.cancelEdit();
      }
      await Promise.all([this.store.loadUsers(), this.store.loadGroups()]);
    } catch (err) {
      this.store.loadError.set(
        apiErrorFor(err, msg('users.deleteUserFailed', { username: user.username }))
      );
    } finally {
      this.deletingUserId.set(null);
    }
  }

  /**
   * Activate or deactivate an account. The backend refuses to deactivate the last
   * active administrator, so the error it returns is surfaced as-is rather than
   * second-guessed here.
   */
  protected async toggleActive(user: User): Promise<void> {
    const target = !user.is_active;
    if (
      !target &&
      !confirm(this.i18n.translate('users.confirmDeactivate', { username: user.username }))
    ) {
      return;
    }
    this.store.clearMessages();
    this.togglingUserId.set(user.id);
    try {
      await this.usersService.setActive(user.id, target);
      this.store.successMessage.set(
        msg(target ? 'users.userActivated' : 'users.userDeactivated', { username: user.username })
      );
      await this.store.loadUsers();
    } catch (err) {
      this.store.loadError.set(
        apiErrorFor(
          err,
          msg(target ? 'users.activateFailed' : 'users.deactivateFailed', {
            username: user.username,
          })
        )
      );
    } finally {
      this.togglingUserId.set(null);
    }
  }

  protected startEdit(user: User): void {
    this.editingId.set(user.id);
    this.formError.set(null);
    this.store.successMessage.set(null);
    this.model.set({ password: '', confirm: '' });
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
    this.formError.set(null);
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
      const target = this.editingUser();
      if (!target) {
        return;
      }
      this.saving.set(true);
      try {
        await this.usersService.changePassword(target.id, password);
        this.store.successMessage.set(msg('users.passwordUpdated', { username: target.username }));
        this.editingId.set(null);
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
