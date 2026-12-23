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
import { form, FormField, required, submit } from '@angular/forms/signals';

import { ROLES, Role, User, parseRole, roleLabel } from '../../../core/auth.models';
import { GroupWithMembers } from '../../../core/group.models';
import { GroupsService } from '../../../core/groups.service';
import { eventValue } from '../../../shared/event-value';
import { FieldError } from '../../../shared/field-error/field-error';
import { SortHeader } from '../../../shared/sort-header/sort-header';
import { TableSearch } from '../../../shared/table-search/table-search';
import { TableSort, compareText, matchesQuery } from '../../../shared/table-sort';
import { UserMultiSelect } from '../../../shared/user-multi-select/user-multi-select';
import { I18nService, Message, fieldMessage, msg } from '../../../core/i18n/i18n.service';
import { UsersPageStore, apiErrorFor, roleBadge } from '../users-page.store';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

type GroupColumn = 'name' | 'description' | 'role' | 'members';

/** Compare two groups on a column, ascending. Roles sort by privilege. */
function compareGroups(column: GroupColumn, a: GroupWithMembers, b: GroupWithMembers): number {
  switch (column) {
    case 'name':
      return compareText(a.name, b.name);
    case 'description':
      return compareText(a.description, b.description);
    case 'role':
      return ROLES.indexOf(a.role) - ROLES.indexOf(b.role);
    case 'members':
      return a.member_count - b.member_count;
  }
}

/** "Groups" tab: the groups, the role each grants, and their members. */
@Component({
  selector: 'app-group-list',
  imports: [FieldError, FormField, UserMultiSelect, SortHeader, TableSearch, TranslatePipe],
  templateUrl: './group-list.html',
  styleUrl: './group-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupList {
  private readonly i18n = inject(I18nService);
  private readonly store = inject(UsersPageStore);
  private readonly groupsService = inject(GroupsService);

  protected readonly groups = this.store.groups;
  /** Roles offered in the group form, most privileged first. */
  protected readonly roleOptions = [...ROLES].reverse();
  protected readonly roleLabel = roleLabel;
  protected readonly roleBadge = roleBadge;

  // ── Filters and sort ────────────────────────────────────────────────────────
  protected readonly groupQuery = signal('');
  protected readonly groupRoleFilter = signal<Role | ''>('');
  protected readonly groupSort = new TableSort<GroupColumn>({
    key: 'groups',
    columns: ['name', 'description', 'role', 'members'],
    column: 'name',
  });
  protected readonly visibleGroups = computed(() => {
    const role = this.groupRoleFilter();
    const rows = this.groups().filter(
      g => (!role || g.role === role) && matchesQuery(this.groupQuery(), g.name, g.description)
    );
    return this.groupSort.apply(rows, compareGroups);
  });

  // ── Group form (create or edit) ─────────────────────────────────────────────
  protected readonly saving = signal(false);
  protected readonly savingGroup = signal(false);
  protected readonly groupFormError = signal<Message | null>(null);
  protected readonly groupModel = signal({ name: '', description: '', role: 'guest' as Role });
  protected readonly groupForm = form(this.groupModel, path => {
    required(path.name, fieldMessage('users.groupNameRequired'));
  });
  private readonly groupNameInput = viewChild<ElementRef<HTMLInputElement>>('groupNameInput');
  protected readonly showGroupForm = signal(false);
  /** Id of the group the form edits, or null when it creates a new one. */
  protected readonly editedGroupId = signal<number | null>(null);

  // ── Members ─────────────────────────────────────────────────────────────────
  protected readonly editingGroupId = signal<number | null>(null);
  protected readonly selectedUserIds = signal<number[]>([]);
  protected readonly addingMembers = signal(false);
  protected readonly groupMembers = signal<User[]>([]);
  protected readonly loadingMembers = signal(false);
  protected readonly membersError = signal<Message | null>(null);
  protected readonly removingMemberId = signal<number | null>(null);

  /** Users that are not members of the group being edited yet. */
  protected readonly assignableUsers = computed(() => {
    const memberIds = new Set(this.groupMembers().map(m => m.id));
    return this.store.users().filter(u => !memberIds.has(u.id));
  });

  constructor() {
    effect(() => this.groupNameInput()?.nativeElement.focus());
  }

  protected onGroupRoleFilter(event: Event): void {
    this.groupRoleFilter.set(parseRole(eventValue(event)) ?? '');
  }

  /** Creates the group, or saves the one being edited when `editedGroupId` is set. */
  protected async submitGroup(): Promise<void> {
    this.groupFormError.set(null);
    submit(this.groupForm, async () => {
      const { name, description, role } = this.groupModel();
      if (!name.trim()) {
        this.groupFormError.set(msg('users.groupNameRequired'));
        return;
      }
      const groupId = this.editedGroupId();
      this.savingGroup.set(true);
      try {
        if (groupId === null) {
          await this.groupsService.create(name, description, role);
          this.store.successMessage.set(msg('users.groupCreated', { name }));
        } else {
          await this.groupsService.update(groupId, name, description, role);
          this.store.successMessage.set(msg('users.groupUpdated', { name }));
        }
        this.closeGroupForm();
        await this.store.loadGroups();
      } catch (err) {
        const fallback =
          groupId === null ? msg('users.createGroupFailed') : msg('users.updateGroupFailed');
        this.groupFormError.set(apiErrorFor(err, fallback));
      } finally {
        this.savingGroup.set(false);
      }
    });
  }

  protected startCreateGroup(): void {
    this.editedGroupId.set(null);
    this.resetGroupModel();
    this.groupFormError.set(null);
    this.showGroupForm.set(true);
  }

  /** Opens the group form on an existing group, so its granted role can be changed. */
  protected startEditGroup(group: GroupWithMembers): void {
    this.editedGroupId.set(group.id);
    this.groupModel.set({ name: group.name, description: group.description, role: group.role });
    this.groupFormError.set(null);
    this.store.successMessage.set(null);
    this.showGroupForm.set(true);
  }

  protected closeGroupForm(): void {
    this.showGroupForm.set(false);
    this.editedGroupId.set(null);
    this.resetGroupModel();
    this.groupFormError.set(null);
  }

  private resetGroupModel(): void {
    this.groupForm().reset({ name: '', description: '', role: 'guest' });
  }

  protected async startEditingGroup(groupId: number): Promise<void> {
    if (this.editingGroupId() === groupId) {
      this.cancelEditingGroup();
      return;
    }
    this.editingGroupId.set(groupId);
    this.selectedUserIds.set([]);
    this.membersError.set(null);
    this.store.successMessage.set(null);
    await this.loadGroupMembers(groupId);
  }

  protected cancelEditingGroup(): void {
    this.editingGroupId.set(null);
    this.selectedUserIds.set([]);
    this.groupMembers.set([]);
    this.membersError.set(null);
  }

  protected async addSelectedUsersToGroup(): Promise<void> {
    const groupId = this.editingGroupId();
    const userIds = this.selectedUserIds();
    if (groupId === null || userIds.length === 0) {
      return;
    }
    this.membersError.set(null);
    this.addingMembers.set(true);
    try {
      await this.groupsService.addMembers(groupId, userIds);
      this.store.successMessage.set(msg('users.membersAdded', { count: userIds.length }));
      this.selectedUserIds.set([]);
      await Promise.all([this.loadGroupMembers(groupId), this.store.loadGroups()]);
    } catch (err) {
      this.membersError.set(apiErrorFor(err, msg('users.addMembersFailed')));
    } finally {
      this.addingMembers.set(false);
    }
  }

  protected async removeMember(member: User): Promise<void> {
    const groupId = this.editingGroupId();
    if (groupId === null) {
      return;
    }
    this.membersError.set(null);
    this.removingMemberId.set(member.id);
    try {
      await this.groupsService.removeMember(groupId, member.id);
      this.store.successMessage.set(msg('users.memberRemoved', { username: member.username }));
      await Promise.all([this.loadGroupMembers(groupId), this.store.loadGroups()]);
    } catch (err) {
      this.membersError.set(
        apiErrorFor(err, msg('users.removeMemberFailed', { username: member.username }))
      );
    } finally {
      this.removingMemberId.set(null);
    }
  }

  protected async deleteGroup(group: GroupWithMembers): Promise<void> {
    if (!confirm(this.i18n.translate('users.confirmDeleteGroup', { name: group.name }))) {
      return;
    }
    this.saving.set(true);
    try {
      await this.groupsService.delete(group.id);
      this.store.successMessage.set(msg('users.groupDeleted', { name: group.name }));
      if (this.editingGroupId() === group.id) {
        this.cancelEditingGroup();
      }
      if (this.editedGroupId() === group.id) {
        this.closeGroupForm();
      }
      await this.store.loadGroups();
    } catch (err) {
      this.store.loadError.set(
        apiErrorFor(err, msg('users.deleteGroupFailed', { name: group.name }))
      );
    } finally {
      this.saving.set(false);
    }
  }

  private async loadGroupMembers(groupId: number): Promise<void> {
    this.loadingMembers.set(true);
    try {
      this.groupMembers.set(await this.groupsService.getMembers(groupId));
    } catch {
      this.groupMembers.set([]);
      this.membersError.set(msg('users.loadMembersFailed'));
    } finally {
      this.loadingMembers.set(false);
    }
  }
}
