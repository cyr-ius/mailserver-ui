import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { TlsCertificate } from '../../../core/mailserver.models';
import { Tls } from './tls';

const CERT: TlsCertificate = {
  ssl_type: 'manual',
  configured: true,
  subject: 'CN=mail.example.com',
  issuer: 'CN=Test CA',
  not_before: '2026-01-01',
  not_after: '2027-01-01',
  days_remaining: 90,
  domains: ['mail.example.com'],
};

async function render(cert: TlsCertificate) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Tls);
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock.expectOne('/api/mailserver/tls').flush(cert);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, httpMock, el: fixture.nativeElement as HTMLElement };
}

describe('Tls', () => {
  it('shows the certificate with a green badge while it is far from expiry', async () => {
    const { el } = await render(CERT);

    expect(el.textContent).toContain('CN=mail.example.com');
    expect(el.textContent).toContain('mail.example.com');
    const badge = el.querySelector('dd .badge')!;
    expect(badge.classList).toContain('text-bg-success');
    expect(badge.textContent).toContain('90');
  });

  it('warns when the certificate expires within 15 days and flags an expired one', async () => {
    const soon = await render({ ...CERT, days_remaining: 7 });
    expect(soon.el.querySelector('dd .badge')!.classList).toContain('text-bg-warning');

    TestBed.resetTestingModule();
    const expired = await render({ ...CERT, days_remaining: -2 });
    const badge = expired.el.querySelector('dd .badge')!;
    expect(badge.classList).toContain('text-bg-danger');
    expect(badge.textContent).toContain('Expired');
  });

  it('reloads the certificate on Refresh', async () => {
    const { fixture, httpMock, el } = await render(CERT);
    const refresh = el.querySelector('button') as HTMLButtonElement;

    refresh.click();
    fixture.detectChanges();
    expect(refresh.disabled).toBe(true);
    httpMock.expectOne('/api/mailserver/tls').flush({ ...CERT, subject: 'CN=renewed' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.textContent).toContain('CN=renewed');
    });
  });
});
