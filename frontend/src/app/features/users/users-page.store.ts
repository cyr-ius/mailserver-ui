import { Injectable, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';

import { Message, msg, serverDetail } from '../../core/i18n/i18n.service';
import { Role, User } from '../../core/auth.models';
import { GroupWithMembers } from '../../core/group.models';
import { GroupsService } from '../../core/groups.service';
import { UsersService } from '../../core/users.service';

/** Bootstrap contextual colour per role, most privileged first in the UI. */
const ROLE_BADGE: Record<Role, string> = {
  admin: 'text-bg-danger',
  mailbox_manager: 'text-bg-primary',
  guest: 'text-bg-secondary',
};

/** Badge class of a role. */
export function roleBadge(role: Role): string {
  return ROLE_BADGE[role] ?? 'text-bg-secondary';
}

/** Surfaces the API `detail` when there is one, otherwise a caller-supplied fallback. */
export function apiErrorFor(err: unknown, fallback: Message): Message {
  if (err instanceof HttpErrorResponse) {
    const detail: unknown = err.error?.detail;
    if (typeof detail === 'string' && detail) {
      return serverDetail(detail);
    }
  }
  return fallback;
}

/**
 * State shared by the tabs of the "Users & Groups" page: both lists, since a
 * change on one tab changes the other (a deleted user leaves its groups), and
 * the page-level messages. Provided by the page, so it lives as long as it.
 */
@Injectable()
export class UsersPageStore {
  private readonly usersService = inject(UsersService);
  private readonly groupsService = inject(GroupsService);

  readonly users = signal<User[]>([]);
  readonly groups = signal<GroupWithMembers[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<Message | null>(null);
  readonly successMessage = signal<Message | null>(null);

  async loadUsers(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      this.users.set(await this.usersService.list());
    } catch {
      this.loadError.set(msg('users.loadUsersFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  async loadGroups(): Promise<void> {
    try {
      this.groups.set(await this.groupsService.list());
    } catch {
      this.loadError.set(msg('users.loadGroupsFailed'));
    }
  }

  /** Clear the messages before a new action. */
  clearMessages(): void {
    this.loadError.set(null);
    this.successMessage.set(null);
  }
}
