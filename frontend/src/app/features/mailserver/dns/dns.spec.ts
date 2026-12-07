import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { Dns } from './dns';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Dns);
  const httpMock = TestBed.inject(HttpTestingController);
  return { fixture, httpMock, el: fixture.nativeElement as HTMLElement };
}

describe('Dns', () => {
  it('lists the records of each hosted domain, flagging the DKIM ones', async () => {
    const { fixture, httpMock, el } = setup();
    httpMock.expectOne('/api/mailserver/dns').flush([
      {
        domain: 'example.com',
        records: [
          { name: 'example.com', type: 'MX', value: '10 mail.example.com.', suggested: true },
          { name: 'mail._domainkey', type: 'TXT', value: 'v=DKIM1; p=abc', suggested: false },
        ],
      },
    ]);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.textContent).toContain('example.com');
    expect(el.textContent).toContain('10 mail.example.com.');
    expect(el.textContent).toContain('DKIM');
    expect(el.querySelectorAll('tbody tr')).toHaveLength(2);
    httpMock.verify();
  });

  it('tells when no domain is hosted yet', async () => {
    const { fixture, httpMock, el } = setup();
    httpMock.expectOne('/api/mailserver/dns').flush([]);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.textContent).toContain('No hosted domain yet');
  });

  it('shows an alert when the records cannot be loaded', async () => {
    const { fixture, httpMock, el } = setup();
    httpMock.expectOne('/api/mailserver/dns').flush('boom', { status: 500, statusText: 'Error' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Unable to load the DNS records.'
    );
  });
});
