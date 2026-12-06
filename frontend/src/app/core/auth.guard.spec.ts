import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';

import { Role, SessionUser } from './auth.models';
import { adminGuard, authGuard, guestGuard, mailboxManagerGuard } from './auth.guard';
import { AuthService } from './auth.service';

/** An AuthService stand-in whose session is already probed (or probed on demand). */
function fakeAuth(role: Role | null, loaded = true) {
  const user = signal<SessionUser | null>(
    role ? { username: 'alice', display_name: 'Alice', role, provider: 'local' } : null,
  );
  const isLoaded = signal(loaded);
  return {
    user,
    loaded: isLoaded,
    isAuthenticated: () => user() !== null,
    refreshSession: vi.fn(async () => {
      isLoaded.set(true);
      return user();
    }),
  };
}

/** Run a guard in an injection context and render a redirect as its URL. */
async function run(guard: CanActivateFn, auth: ReturnType<typeof fakeAuth>) {
  TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: auth }] });
  const result = await TestBed.runInInjectionContext(() =>
    guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
  );
  return result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : result;
}

describe('auth guards', () => {
  it('authGuard sends an anonymous visitor to /login', async () => {
    expect(await run(authGuard, fakeAuth(null))).toBe('/login');
  });

  it('authGuard probes the session before deciding', async () => {
    const auth = fakeAuth('guest', false);
    expect(await run(authGuard, auth)).toBe(true);
    expect(auth.refreshSession).toHaveBeenCalledOnce();
  });

  it.each([
    [adminGuard, 'admin', true],
    [adminGuard, 'mailbox_manager', '/dashboard'],
    [adminGuard, null, '/login'],
    [mailboxManagerGuard, 'mailbox_manager', true],
    [mailboxManagerGuard, 'admin', true],
    [mailboxManagerGuard, 'guest', '/dashboard'],
  ] as const)('role guard %#: %s → %s', async (guard, role, expected) => {
    expect(await run(guard, fakeAuth(role))).toBe(expected);
  });

  it('guestGuard sends a signed-in user to /dashboard and lets a visitor in', async () => {
    expect(await run(guestGuard, fakeAuth('guest'))).toBe('/dashboard');
    TestBed.resetTestingModule();
    expect(await run(guestGuard, fakeAuth(null))).toBe(true);
  });
});
