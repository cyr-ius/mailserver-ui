import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Environment } from './environment';

function setup() {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(Environment);
  const httpMock = TestBed.inject(HttpTestingController);
  return { fixture, httpMock, el: fixture.nativeElement as HTMLElement };
}

describe('Environment', () => {
  it('lists the variables of the container and its warnings', async () => {
    const { fixture, httpMock, el } = setup();
    httpMock.expectOne('/api/mailserver/environment').flush({
      variables: { SSL_TYPE: 'manual', ENABLE_CLAMAV: '1' },
      dkim_backend: 'opendkim',
      global_relay_host: '',
      postmaster_address: 'postmaster@example.com',
      ssl_type: 'manual',
      account_provisioner: 'FILE',
      managesieve_enabled: true,
      quotas_enabled: true,
      spam_filter: 'rspamd',
      amavis_enabled: false,
      clamav_enabled: true,
      postgrey_enabled: false,
      update_check_enabled: false,
      warnings: [{ level: 'warning', variables: ['ENABLE_CLAMAV'], message: 'Needs more memory' }],
    });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.textContent).toContain('SSL_TYPE');
    expect(el.textContent).toContain('manual');
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Needs more memory');
  });

  it('shows an alert when the container cannot be reached', async () => {
    const { fixture, httpMock, el } = setup();
    httpMock
      .expectOne('/api/mailserver/environment')
      .flush({ detail: 'down' }, { status: 502, statusText: 'Bad Gateway' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('.alert-danger')?.textContent).toContain('could not be reached');
  });
});
