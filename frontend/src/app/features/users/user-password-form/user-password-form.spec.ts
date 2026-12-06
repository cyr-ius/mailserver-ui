import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { User } from '../../../core/auth.models';
import { UsersPageStore } from '../users-page.store';
import { UserPasswordForm } from './user-password-form';

const USER: User = {
  id: 5,
  username: 'alice',
  display_name: 'alice',
  role: 'guest',
  effective_role: 'guest',
  provider: 'local',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
  last_login_at: null,
};

describe('UserPasswordForm', () => {
  it('shows the field error under the empty new password', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), UsersPageStore],
    });
    const fixture = TestBed.createComponent(UserPasswordForm);
    fixture.componentRef.setInput('user', USER);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const input = el.querySelector<HTMLInputElement>('#pw-5')!;
    input.dispatchEvent(new Event('blur'));
    await fixture.whenStable();

    expect(el.querySelector('#pw-error-5')?.textContent).toContain('password is required');
    expect(input.getAttribute('aria-describedby')).toContain('pw-error-5');
  });
});
