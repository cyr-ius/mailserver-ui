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
import { DatePipe } from '@angular/common';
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
import { I18nService } from '../../../core/i18n/i18n.service';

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
  imports: [PasswordPolicy, FormField, DatePipe, SortHeader, TableSearch],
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
  protected readonly userCreationError = signal<string | null>(null);
  protected readonly deletingUserId = signal<number | null>(null);
  protected readonly togglingUserId = signal<number | null>(null);
  protected readonly userModel = signal({
    username: '',
    display_name: '',
    password: '',
    confirm: '',
  });
  protected readonly userForm = form(this.userModel, path => {
    required(path.username, { message: 'A username is required' });
    required(path.password, { message: 'A password is required' });
    required(path.confirm, { message: 'Please confirm the password' });
  });
  private readonly usernameInput = viewChild<ElementRef<HTMLInputElement>>('usernameInput');

  // ── Password reset ──────────────────────────────────────────────────────────
  /** Id of the local user whose password is being edited, or null. */
  protected readonly editingId = signal<number | null>(null);
  protected readonly saving = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly model = signal({ password: '', confirm: '' });
  protected readonly passwordForm = form(this.model, path => {
    required(path.password, { message: 'A password is required' });
    required(path.confirm, { message: 'Please confirm the password' });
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
        this.userCreationError.set(this.i18n.translate(policyError));
        return;
      }
      if (password !== confirm) {
        this.userCreationError.set('Passwords do not match.');
        return;
      }
      this.creatingUser.set(true);
      try {
        await this.usersService.create(username, display_name, password);
        this.store.successMessage.set(
          `User "${username}" created. Add it to a group to grant a role.`
        );
        this.cancelCreateUser();
        await this.store.loadUsers();
      } catch (err) {
        this.userCreationError.set(apiErrorFor(err, 'Unable to create the user.'));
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
    if (!confirm(`Are you sure you want to delete the account "${user.username}"?`)) {
      return;
    }
    this.store.clearMessages();
    this.deletingUserId.set(user.id);
    try {
      await this.usersService.delete(user.id);
      this.store.successMessage.set(`User "${user.username}" deleted.`);
      if (this.editingId() === user.id) {
        this.cancelEdit();
      }
      await Promise.all([this.store.loadUsers(), this.store.loadGroups()]);
    } catch (err) {
      this.store.loadError.set(apiErrorFor(err, `Unable to delete "${user.username}".`));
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
      !confirm(`Deactivate "${user.username}"? They will no longer be able to sign in.`)
    ) {
      return;
    }
    this.store.clearMessages();
    this.togglingUserId.set(user.id);
    try {
      await this.usersService.setActive(user.id, target);
      this.store.successMessage.set(
        `User "${user.username}" ${target ? 'activated' : 'deactivated'}.`
      );
      await this.store.loadUsers();
    } catch (err) {
      this.store.loadError.set(
        apiErrorFor(err, `Unable to ${target ? 'activate' : 'deactivate'} "${user.username}".`)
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
        this.formError.set(this.i18n.translate(policyError));
        return;
      }
      if (password !== confirm) {
        this.formError.set('Passwords do not match.');
        return;
      }
      const target = this.editingUser();
      if (!target) {
        return;
      }
      this.saving.set(true);
      try {
        await this.usersService.changePassword(target.id, password);
        this.store.successMessage.set(`Password updated for ${target.username}.`);
        this.editingId.set(null);
      } catch (err) {
        this.formError.set(this.messageFor(err));
      } finally {
        this.saving.set(false);
      }
    });
  }

  private messageFor(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 409) {
        return 'This account is managed by the identity provider.';
      }
      if (err.status === 422) {
        return 'The password does not meet the password policy.';
      }
    }
    return 'Unable to update the password. Please try again.';
  }
}
