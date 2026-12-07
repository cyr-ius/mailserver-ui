import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { OidcSettings } from '../../../core/settings.models';
import { Oidc } from './oidc';

const STORED: OidcSettings = {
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
};

describe('Oidc settings', () => {
  it('shows a field set by an environment variable read-only, with its origin', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(Oidc);
    TestBed.inject(HttpTestingController).expectOne('/api/settings/oidc').flush(STORED);
    await fixture.whenStable();

    const page: HTMLElement = fixture.nativeElement;
    const issuer = page.querySelector<HTMLInputElement>('#oidc-issuer');
    const clientId = page.querySelector<HTMLInputElement>('#oidc-client-id');
    expect(issuer?.disabled).toBe(true);
    expect(clientId?.disabled).toBe(false);
    expect(page.querySelector('[data-testid="locked-issuer"]')?.textContent).toContain(
      'OIDC_ISSUER'
    );
    expect(page.querySelector('[data-testid="locked-client_id"]')).toBeNull();
  });

  it('sends the locked value back unchanged on save', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(Oidc);
    const httpMock = TestBed.inject(HttpTestingController);
    httpMock.expectOne('/api/settings/oidc').flush(STORED);
    await fixture.whenStable();

    const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
    form.dispatchEvent(new Event('submit'));
    const req = httpMock.expectOne({ method: 'PUT', url: '/api/settings/oidc' });

    expect(req.request.body.issuer).toBe('https://idp.example');
    expect(req.request.body.client_secret).toBeUndefined();
    req.flush(STORED);
    httpMock.verify();
  });

  it('shows the issuer error under the field and does not save without an issuer', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(Oidc);
    const httpMock = TestBed.inject(HttpTestingController);
    httpMock.expectOne('/api/settings/oidc').flush({ ...STORED, issuer: '', locked_fields: {} });
    await fixture.whenStable();

    await fixture.componentInstance['onSubmit']();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('#oidc-issuer-error')?.textContent).toContain('issuer URL is required');
    expect(el.querySelector('#oidc-issuer')?.getAttribute('aria-describedby')).toBe(
      'oidc-issuer-error'
    );
    httpMock.verify();
  });
});
