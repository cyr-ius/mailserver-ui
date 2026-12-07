import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Restrictions } from './restrictions';

interface PageApi {
  restrictionModel: { set: (v: unknown) => void };
  onAdd: () => void;
}

async function settle(fixture: ComponentFixture<unknown>) {
  await fixture.whenStable();
  await new Promise(resolve => setTimeout(resolve));
  fixture.detectChanges();
}

async function render() {
  localStorage.clear();
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Restrictions);
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock.expectOne('/api/mailserver/restrictions/send').flush([
    { kind: 'send', address: '@spam.test' },
    { kind: 'send', address: 'bob@example.com' },
  ]);
  await settle(fixture);
  return { fixture, httpMock, el: fixture.nativeElement as HTMLElement };
}

describe('Restrictions', () => {
  it('filters the list by domain or address', async () => {
    const { fixture, el } = await render();
    const rows = () => el.querySelectorAll('tbody tr');
    expect(rows()).toHaveLength(2);

    const select = el.querySelector('select') as HTMLSelectElement;
    select.value = 'domain';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('@spam.test');
  });

  it('loads the other list when the kind changes', async () => {
    const { fixture, httpMock, el } = await render();

    const tabs = Array.from(el.querySelectorAll('[role="group"] button')) as HTMLButtonElement[];
    tabs[1].click();
    httpMock
      .expectOne('/api/mailserver/restrictions/receive')
      .flush([{ kind: 'receive', address: 'eve@evil.test' }]);
    await settle(fixture);

    expect(el.textContent).toContain('eve@evil.test');
  });

  it('refuses an entry without an at sign and adds a valid one in lower case', async () => {
    const { fixture, httpMock, el } = await render();
    const page = fixture.componentInstance as unknown as PageApi;

    page.restrictionModel.set({ address: 'nothing' });
    page.onAdd();
    await settle(fixture);
    expect(el.querySelector('.alert-danger')).not.toBeNull();
    httpMock.expectNone(r => r.method === 'POST');

    page.restrictionModel.set({ address: '@Bad.TEST' });
    page.onAdd();
    const req = httpMock.expectOne(r => r.method === 'POST');
    expect(req.request.body).toEqual({ address: '@bad.test' });
    req.flush({ kind: 'send', address: '@bad.test' });
    await settle(fixture);
    httpMock.expectOne('/api/mailserver/restrictions/send').flush([]);
  });
});
