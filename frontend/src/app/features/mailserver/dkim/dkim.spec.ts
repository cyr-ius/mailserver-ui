import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Dkim } from './dkim';

interface PageApi {
  dkimModel: { set: (v: unknown) => void };
  onGenerate: () => void;
  onMigrate: () => Promise<void>;
}

const KEY = {
  domain: 'example.com',
  selector: 'mail',
  record_name: 'mail._domainkey.example.com.',
  public_key: 'abc',
  txt_value: 'v=DKIM1; k=rsa; p=abc',
  signing_configured: true,
};

async function settle(fixture: ComponentFixture<unknown>) {
  await fixture.whenStable();
  await new Promise(resolve => setTimeout(resolve));
  fixture.detectChanges();
}

async function render(candidates: string[] = []) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Dkim);
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock.expectOne('/api/mailserver/dkim').flush([KEY]);
  httpMock.expectOne('/api/mailserver/dkim/migration').flush({ candidates });
  await settle(fixture);
  return {
    fixture,
    httpMock,
    el: fixture.nativeElement as HTMLElement,
    page: fixture.componentInstance as unknown as PageApi,
  };
}

describe('Dkim', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the generated records', async () => {
    const { el } = await render();

    expect(el.textContent).toContain('mail._domainkey.example.com.');
    expect(el.textContent).toContain('v=DKIM1; k=rsa; p=abc');
  });

  it('generates a key with the form values and shows the confirmation', async () => {
    const { fixture, httpMock, el, page } = await render();
    page.dkimModel.set({ domain: ' Example.COM ', selector: 'sel', keySize: '4096' });

    page.onGenerate();
    const req = httpMock.expectOne(r => r.method === 'POST' && r.url === '/api/mailserver/dkim');
    expect(req.request.body).toEqual({ domain: 'example.com', selector: 'sel', key_size: 4096 });
    const other = { ...KEY, record_name: 'other', signing_configured: false };
    req.flush([KEY, other]);
    await settle(fixture);

    expect(el.querySelector('.alert-success')).not.toBeNull();
    expect(el.querySelectorAll('[data-testid="dkim-not-declared"]').length).toBe(1);
  });

  it('migrates the OpenDKIM keys only once the user confirms', async () => {
    const { fixture, httpMock, el, page } = await render(['example.com']);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);

    await page.onMigrate();
    httpMock.expectNone(r => r.method === 'POST');

    confirmSpy.mockReturnValue(true);
    const migrating = page.onMigrate();
    httpMock
      .expectOne(r => r.method === 'POST' && r.url === '/api/mailserver/dkim/migration')
      .flush({ keys: [KEY], migrated_domains: ['example.com'], restart_required: true });
    await migrating;
    fixture.detectChanges();

    expect(el.querySelector('.alert-success')?.textContent).toContain('example.com');
  });
});
