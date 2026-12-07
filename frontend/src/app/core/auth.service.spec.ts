import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { AuthConfig, SessionUser } from './auth.models';
import { AuthService } from './auth.service';

const ALICE: SessionUser = {
  username: 'alice',
  display_name: 'Alice',
  role: 'mailbox_manager',
  provider: 'local',
  must_change_password: false,
  theme: 'auto',
};

describe('AuthService', () => {
  let auth: AuthService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    auth = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('treats a rejected session probe as signed out, and marks the session as probed', async () => {
    const probe = auth.refreshSession();
    httpMock.expectOne('/api/auth/me').flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(await probe).toBeNull();
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.loaded()).toBe(true);
  });

  it('derives the role flags from the signed-in user', async () => {
    const login = auth.login({ username: 'alice', password: 'secret' });
    const req = httpMock.expectOne('/api/auth/login');
    expect(req.request.method).toBe('POST');
    req.flush(ALICE);
    await login;

    expect(auth.canManageMailboxes()).toBe(true);
    expect(auth.isAdmin()).toBe(false);
  });

  it('clears the local session even when the logout call fails', async () => {
    const login = auth.login({ username: 'alice', password: 'secret' });
    httpMock.expectOne('/api/auth/login').flush(ALICE);
    await login;

    const logout = auth.logout();
    httpMock.expectOne('/api/auth/logout').flush(null, { status: 500, statusText: 'Error' });
    await expect(logout).rejects.toBeTruthy();
    expect(auth.user()).toBeNull();
  });

  it('exposes the server-side switches of the public configuration', async () => {
    expect(auth.patsEnabled()).toBe(false);
    const config: AuthConfig = {
      local_enabled: true,
      oidc_enabled: false,
      pats_enabled: true,
      update_check_enabled: false,
      swagger_enabled: false,
    };
    const load = auth.loadConfig();
    httpMock.expectOne('/api/auth/config').flush(config);
    await load;

    expect(auth.patsEnabled()).toBe(true);
    expect(auth.updateCheckEnabled()).toBe(false);
  });
});
