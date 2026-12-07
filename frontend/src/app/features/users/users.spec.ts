import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { User } from '../../core/auth.models';
import { GroupList } from './group-list/group-list';
import { UserCreateForm } from './user-create-form/user-create-form';
import { UserList } from './user-list/user-list';
import { UsersPageStore } from './users-page.store';

function user(id: number, username: string, extra: Partial<User> = {}): User {
  return {
    id,
    username,
    display_name: username,
    role: 'guest',
    effective_role: 'guest',
    provider: 'local',
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    last_login_at: null,
    ...extra,
  };
}

const USERS = [
  user(1, 'root', { role: 'admin', effective_role: 'admin' }),
  user(2, 'alice', { effective_role: 'mailbox_manager' }),
  user(3, 'bob', { provider: 'oidc', is_active: false }),
];

/** Render a tab of the page with the shared store already holding USERS. */
async function render<T>(component: Type<T>) {
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), UsersPageStore],
  });
  TestBed.inject(UsersPageStore).users.set(USERS);
  const fixture = TestBed.createComponent(component);
  await fixture.whenStable();
  return fixture.componentInstance;
}

const names = (rows: User[]) => rows.map(row => row.username);

describe('Users & Groups page', () => {
  it('filters the accounts on the effective role, the provider and the status', async () => {
    const list = await render(UserList);
    expect(names(list['visibleUsers']())).toEqual(['alice', 'bob', 'root']);

    list['userRoleFilter'].set('mailbox_manager');
    expect(names(list['visibleUsers']())).toEqual(['alice']);

    list['userRoleFilter'].set('');
    list['userProviderFilter'].set('oidc');
    expect(names(list['visibleUsers']())).toEqual(['bob']);

    list['userProviderFilter'].set('');
    list['userStatusFilter'].set('active');
    expect(names(list['visibleUsers']())).toEqual(['alice', 'root']);
  });

  it('does not create an account whose password breaks the policy', async () => {
    const list = await render(UserCreateForm);
    list['userModel'].set({
      username: 'carol',
      display_name: '',
      password: 'short',
      confirm: 'short',
    });
    await list['createUser']();

    expect(list['userCreationError']()).toBeTruthy();
    TestBed.inject(HttpTestingController).expectNone('/api/users');
  });

  it('offers only the users that are not members of the group yet', async () => {
    const groups = await render(GroupList);
    const httpMock = TestBed.inject(HttpTestingController);

    const opening = groups['startEditingGroup'](7);
    httpMock.expectOne('/api/groups/7/members').flush([USERS[0]]);
    await opening;

    expect(names(groups['assignableUsers']())).toEqual(['alice', 'bob']);
  });

  it('shows the field error under the empty username of the account form', async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), UsersPageStore],
    });
    const fixture = TestBed.createComponent(UserCreateForm);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const input = el.querySelector<HTMLInputElement>('#newUsername')!;
    input.dispatchEvent(new Event('blur'));
    await fixture.whenStable();

    expect(el.querySelector('#newUsername-error')?.textContent).toContain('username is required');
    expect(input.classList).toContain('is-invalid');
  });

  it('shows the field error under the empty name of the group form', async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), UsersPageStore],
    });
    const fixture = TestBed.createComponent(GroupList);
    fixture.componentInstance['startCreateGroup']();
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    el.querySelector<HTMLInputElement>('#groupName')!.dispatchEvent(new Event('blur'));
    await fixture.whenStable();

    expect(el.querySelector('#groupName-error')?.textContent).toContain('name is required');
  });
});
