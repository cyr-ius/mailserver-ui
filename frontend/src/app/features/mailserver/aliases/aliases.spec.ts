import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Aliases } from './aliases';

interface PageApi {
  systemAliasModel: { set: (v: unknown) => void };
  onAddSystemAlias: () => void;
}

async function settle(fixture: ComponentFixture<unknown>) {
  await fixture.whenStable();
  await new Promise(resolve => setTimeout(resolve));
  fixture.detectChanges();
}

async function render() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Aliases);
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock
    .expectOne('/api/mailserver/system-aliases')
    .flush([{ name: 'root', targets: ['admin@example.com'] }]);
  httpMock
    .expectOne('/api/mailserver/regex-aliases')
    .flush([{ pattern: '/^info@example\\.com$/', targets: ['team@example.com'] }]);
  await settle(fixture);
  return { fixture, httpMock, el: fixture.nativeElement as HTMLElement };
}

describe('Aliases', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the system and the regex aliases', async () => {
    const { el } = await render();

    expect(el.textContent).toContain('root');
    expect(el.textContent).toContain('admin@example.com');
    expect(el.textContent).toContain('team@example.com');
  });

  it('refuses a system alias name that carries a domain, without calling the API', async () => {
    const { fixture, httpMock, el } = await render();
    const page = fixture.componentInstance as unknown as PageApi;
    page.systemAliasModel.set({ name: 'root@example.com', targets: 'a@example.com' });

    page.onAddSystemAlias();
    await settle(fixture);

    expect(el.querySelector('.alert-danger')).not.toBeNull();
    httpMock.expectNone(r => r.method === 'POST');
  });

  it('creates a system alias with the targets split on commas', async () => {
    const { fixture, httpMock } = await render();
    const page = fixture.componentInstance as unknown as PageApi;
    page.systemAliasModel.set({ name: 'Postmaster', targets: 'a@example.com, b@example.com' });

    page.onAddSystemAlias();
    const req = httpMock.expectOne(r => r.method === 'POST');
    expect(req.request.body).toEqual({
      name: 'postmaster',
      targets: ['a@example.com', 'b@example.com'],
    });
    req.flush({ name: 'postmaster', targets: [] });
    await settle(fixture);
    httpMock.expectOne('/api/mailserver/system-aliases').flush([]);
    httpMock.expectOne('/api/mailserver/regex-aliases').flush([]);
  });

  it('deletes nothing when the confirmation is declined', async () => {
    const { el, httpMock } = await render();
    vi.spyOn(window, 'confirm').mockReturnValue(false);

    (el.querySelector('li button.btn-outline-danger') as HTMLButtonElement).click();

    httpMock.expectNone(r => r.method === 'DELETE');
  });
});
