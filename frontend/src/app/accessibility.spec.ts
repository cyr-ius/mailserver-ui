import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { axeViolations } from '../testing/axe';
import { User } from './core/auth.models';
import { MailboxesService } from './core/mailboxes.service';
import { Login } from './features/login/login';
import { Mailboxes } from './features/mailboxes/mailboxes';
import { Postfix } from './features/mailserver/postfix/postfix';
import { Mail } from './features/settings/mail/mail';
import { Oidc } from './features/settings/oidc/oidc';
import { GroupList } from './features/users/group-list/group-list';
import { UserList } from './features/users/user-list/user-list';
import { UsersPageStore } from './features/users/users-page.store';

const ALICE: User = {
  id: 2,
  username: 'alice',
  display_name: 'Alice',
  role: 'guest',
  effective_role: 'guest',
  provider: 'local',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
  last_login_at: null,
};

/** Answers of the endpoints the pages call on load. */
const ANSWERS: Record<string, object> = {
  '/api/auth/config': {
    local_enabled: true,
    oidc_enabled: true,
    pats_enabled: true,
    update_check_enabled: false,
    swagger_enabled: false,
  },
  '/api/settings/oidc': {
    enabled: true,
    issuer: 'https://idp.example',
    client_id: 'ui',
    redirect_uri: '',
    post_logout_redirect_uri: '',
    scope: 'openid',
    oidc_only: false,
    admin_group_claim: '',
    admin_group: '',
    manager_group_claim: '',
    manager_group: '',
    restrict_to_groups: false,
    client_secret_set: true,
    locked_fields: { issuer: 'OIDC_ISSUER' },
  },
  '/api/settings/mail': {
    enabled: true,
    host: 'smtp.example',
    port: 587,
    username: '',
    use_tls: true,
    use_ssl: false,
    from_address: 'ui@example.com',
    recipients: '',
    notify_auth_events: false,
    notify_audit_events: false,
    password_set: false,
    locked_fields: {},
  },
  '/api/mailserver/postfix': [{ key: 'message_size_limit', value: '10240000' }],
  '/api/mailserver/postfix-master': [
    { key: 'submission/inet/smtpd_sasl_security_options', value: 'noanonymous' },
  ],
};

/** Render a page, answer its start-up calls and return its violations. */
async function audit(component: Type<unknown>): Promise<string[]> {
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      UsersPageStore,
      {
        provide: MailboxesService,
        useValue: {
          list: async () => [{ email: 'alice@example.com', domain: 'example.com', quota: '1G' }],
          features: async () => ({ quotas_enabled: true, content_enabled: false }),
          usage: async () => ({ mailboxes: [], total_used_bytes: 0, total_limit_bytes: null }),
        },
      },
    ],
  });
  const store = TestBed.inject(UsersPageStore);
  store.users.set([ALICE]);
  store.groups.set([
    {
      id: 1,
      name: 'ops',
      description: '',
      role: 'mailbox_manager',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      member_count: 1,
    },
  ]);
  const fixture = TestBed.createComponent(component);
  const httpMock = TestBed.inject(HttpTestingController);
  for (const [url, body] of Object.entries(ANSWERS)) {
    httpMock.match(url).forEach(request => request.flush(body));
  }
  await fixture.whenStable();
  return axeViolations(fixture.nativeElement);
}

describe('accessibility (axe-core)', () => {
  it('reports a broken element, so a clean page means something', async () => {
    const broken = document.createElement('div');
    broken.innerHTML = '<img src="logo.png"><button></button><input type="text">';
    document.body.appendChild(broken);
    const violations = await axeViolations(broken);
    broken.remove();

    expect(violations.map(line => line.split(' ')[0])).toEqual(
      expect.arrayContaining(['button-name', 'image-alt', 'label'])
    );
  });

  it.each([
    ['login', Login],
    ['OIDC settings', Oidc],
    ['mail settings', Mail],
    ['users tab', UserList],
    ['groups tab', GroupList],
    ['mailboxes', Mailboxes],
    ['Postfix overrides', Postfix],
  ] as const)('the %s page has no violation', async (_name, component) => {
    expect(await audit(component)).toEqual([]);
  });
});
