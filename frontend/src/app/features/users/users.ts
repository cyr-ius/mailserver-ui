import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { GroupList } from './group-list/group-list';
import { UserList } from './user-list/user-list';
import { UsersPageStore } from './users-page.store';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/** "Users & Groups" page: the two tabs share the lists through UsersPageStore. */
@Component({
  selector: 'app-users',
  imports: [UserList, GroupList, TranslatePipe],
  providers: [UsersPageStore],
  templateUrl: './users.html',
  styleUrl: './users.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Users {
  private readonly store = inject(UsersPageStore);

  protected readonly loading = this.store.loading;
  protected readonly loadError = this.store.loadError;
  protected readonly successMessage = this.store.successMessage;
  protected readonly activeTab = signal<'users' | 'groups'>('users');

  constructor() {
    void this.store.loadUsers();
    void this.store.loadGroups();
  }
}
