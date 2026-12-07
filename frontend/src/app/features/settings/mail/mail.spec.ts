import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { MailSettings } from '../../../core/settings.models';
import { Mail } from './mail';

const STORED: MailSettings = {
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
};

async function render(stored: MailSettings = STORED) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(Mail);
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock.expectOne('/api/settings/mail').flush(stored);
  await fixture.whenStable();
  return { fixture, page: fixture.componentInstance, httpMock };
}

describe('Mail settings', () => {
  it('keeps implicit TLS and STARTTLS exclusive', async () => {
    const { page } = await render();
    page['onTlsModeChange']('ssl');
    expect(page['model']()).toMatchObject({ use_ssl: true, use_tls: false });
    expect(page['tlsMode']()).toBe('ssl');
    page['onTlsModeChange']('none');
    expect(page['model']()).toMatchObject({ use_ssl: false, use_tls: false });
  });

  it('shows the host error under the field and does not save without a host', async () => {
    const { fixture, page, httpMock } = await render();
    page['model'].update(value => ({ ...value, host: ' ' }));
    await page['onSubmit']();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const host = el.querySelector<HTMLInputElement>('#mail-host');
    expect(el.querySelector('#mail-host-error')?.textContent).toContain('An SMTP host is required');
    expect(host?.getAttribute('aria-describedby')).toBe('mail-host-error');
    expect(host?.classList).toContain('is-invalid');
    httpMock.verify();
  });

  it('locks the encryption choice when SMTP_SECURITY sets it', async () => {
    const { fixture } = await render({
      ...STORED,
      locked_fields: { use_tls: 'SMTP_SECURITY', use_ssl: 'SMTP_SECURITY' },
    });
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector<HTMLInputElement>('#tls-ssl')?.matches(':disabled')).toBe(true);
    expect(page.querySelector('[data-testid="locked-use_tls"]')?.textContent).toContain(
      'SMTP_SECURITY'
    );
  });
});
