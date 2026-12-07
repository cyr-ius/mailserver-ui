import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { Logs } from './logs';

const LINES = [
  '2025-07-09T12:34:56.789+00:00 mail postfix/smtpd[857]: connect from unknown',
  '2025-07-09T12:34:57.000+00:00 mail dovecot: imap-login: Login: user=<a@x.example>',
  '2025-07-09T12:34:58.000+00:00 mail postfix/qmgr[858]: 4ABC: removed',
];

describe('Logs', () => {
  beforeEach(() => localStorage.clear());

  it('narrows the log to the product picked in the filter', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(Logs);
    const httpMock = TestBed.inject(HttpTestingController);
    httpMock.expectOne('/api/mailserver/logs').flush({ lines: LINES });
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;

    const select = page.querySelector<HTMLSelectElement>('select')!;
    const options = [...select.options].map(option => option.value);
    expect(options).toEqual(['', 'dovecot', 'postfix']);

    select.value = 'dovecot';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    const rows = page.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('imap-login');
    httpMock.verify();
  });
});
