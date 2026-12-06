import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { I18nService, Message } from '../../core/i18n/i18n.service';
import { Login } from './login';

async function render(oidcError?: string) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
  const fixture = TestBed.createComponent(Login);
  if (oidcError) {
    fixture.componentRef.setInput('error', oidcError);
  }
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock.expectOne('/api/auth/config').flush({
    local_enabled: true,
    oidc_enabled: false,
    pats_enabled: false,
    update_check_enabled: false,
    swagger_enabled: false,
  });
  await fixture.whenStable();
  return { page: fixture.componentInstance, httpMock, fixture };
}

/** The error as shown on screen, in the language of the interface. */
function shown(error: Message | null): string | null {
  return error && TestBed.inject(I18nService).translate(error);
}

describe('Login', () => {
  it('shows the error under an empty required field', async () => {
    const { page, fixture } = await render();
    page['onSubmit']();
    await fixture.whenStable();
    fixture.detectChanges();
    const error = fixture.nativeElement.querySelector('#login-username-error');
    expect(error.textContent).toContain('required');
    expect(fixture.nativeElement.querySelector('#username').getAttribute('aria-describedby')).toBe(
      'login-username-error'
    );
  });

  it('does not call the API while a field is empty', async () => {
    const { page, httpMock } = await render();
    page['model'].set({ username: 'alice', password: '' });
    page['onSubmit']();
    await Promise.resolve();
    httpMock.expectNone('/api/auth/login');
  });

  it.each([
    [401, 'Invalid username or password.'],
    [429, 'Too many attempts. Please try again later.'],
    [500, 'Unable to sign in. Please try again.'],
  ])('explains a %i without telling whether the account exists', async (status, message) => {
    const { page, httpMock, fixture } = await render();
    page['model'].set({ username: 'alice', password: 'secret' });
    page['onSubmit']();
    await fixture.whenStable();
    httpMock.expectOne('/api/auth/login').flush(null, { status, statusText: 'Error' });

    await vi.waitFor(() => expect(shown(page['error']())).toBe(message));
  });

  it('explains why the OIDC sign-in sent the user back', async () => {
    const { page } = await render('forbidden');
    expect(shown(page['error']())).toBe('Your account is not allowed to access this application.');
  });
});
