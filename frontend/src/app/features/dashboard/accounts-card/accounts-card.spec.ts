import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { User } from '../../../core/auth.models';
import { AccountsCard } from './accounts-card';

function user(id: number, provider: 'local' | 'oidc', role: 'admin' | 'guest'): User {
  return {
    id,
    username: `u${id}`,
    display_name: '',
    role,
    effective_role: role,
    provider,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    last_login_at: null,
  };
}

describe('AccountsCard', () => {
  it('counts the administrators and the accounts that come from OIDC', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(AccountsCard);
    fixture.componentRef.setInput('tile', {
      loading: false,
      error: null,
      data: {
        groupCount: 1,
        users: [user(1, 'local', 'admin'), user(2, 'oidc', 'guest'), user(3, 'oidc', 'admin')],
      },
    });
    fixture.detectChanges();
    const page = fixture.componentInstance as unknown as Record<string, () => number>;

    expect(page['adminCount']()).toBe(2);
    expect(page['oidcUserCount']()).toBe(2);
  });
});
