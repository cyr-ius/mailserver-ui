import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { Fail2ban } from './fail2ban';

async function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Fail2ban);
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock
    .expectOne('/api/fail2ban/status')
    .flush({ jails: [], fail2ban_enabled: true, banned_ips: [] });
  await fixture.whenStable();
  return { fixture, httpMock, page: fixture.nativeElement as HTMLElement };
}

describe('Fail2ban', () => {
  it('shows the field error under the IP of the ban form on an empty submit', async () => {
    const { fixture, httpMock, page } = await setup();

    page.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    const input = page.querySelector<HTMLInputElement>('#ban-ip');
    expect(input?.classList).toContain('is-invalid');
    expect(input?.getAttribute('aria-describedby')).toContain('ban-ip-error');
    expect(page.querySelector('#ban-ip-error')?.textContent?.trim()).not.toBe('');
    httpMock.verify();
  });

  it('shows the field error under an empty field of the policy form', async () => {
    const { fixture, httpMock, page } = await setup();

    page.querySelectorAll<HTMLButtonElement>('.nav-link')[1].click();
    httpMock
      .expectOne('/api/fail2ban/policy')
      .flush({ bantime: 604800, findtime: 604800, maxretry: 6, configured: true });
    httpMock.expectOne('/api/fail2ban/config').flush({ content: '' });
    await fixture.whenStable();

    const input = page.querySelector<HTMLInputElement>('#policy-bantime');
    input!.value = '';
    input!.dispatchEvent(new Event('input'));
    page.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    expect(input?.classList).toContain('is-invalid');
    expect(page.querySelector('#policy-bantime-error')?.textContent?.trim()).not.toBe('');
    httpMock.verify();
  });
});
