import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { RelayHost } from '../../../core/mailserver.models';
import { Relay } from './relay';

const RELAYS: RelayHost[] = [
  { sender: '@example.com', host: 'smtp.a.test', port: 587, username: 'u', has_credentials: true },
  { sender: '@other.org', host: 'smtp.b.test', port: 25, username: null, has_credentials: false },
];

interface PageApi {
  relayModel: { set: (v: unknown) => void };
  onCreateRelay: () => void;
}

async function render() {
  localStorage.clear();
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Relay);
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock.expectOne('/api/mailserver/relays').flush(RELAYS);
  httpMock.expectOne('/api/mailserver/relay-exclusions').flush([{ sender: 'ceo@example.com' }]);
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, httpMock, el, page: fixture.componentInstance as unknown as PageApi };
}

describe('Relay', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists relays and exclusions, and filters relays by authentication', async () => {
    const { fixture, el } = await render();
    expect(el.textContent).toContain('ceo@example.com');
    expect(el.textContent).toContain('smtp.a.test');
    expect(el.textContent).toContain('smtp.b.test');

    const select = el.querySelector('select') as HTMLSelectElement;
    select.value = 'none';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(el.textContent).not.toContain('smtp.a.test');
    expect(el.textContent).toContain('smtp.b.test');
  });

  it('creates a relay from a valid form with a lower-cased sender', async () => {
    const { fixture, httpMock, page } = await render();
    page.relayModel.set({
      sender: '@NEW.org',
      host: ' smtp.new ',
      port: 465,
      username: '',
      password: '',
    });

    page.onCreateRelay();
    const req = httpMock.expectOne(r => r.method === 'POST' && r.url === '/api/mailserver/relays');
    expect(req.request.body).toEqual({
      sender: '@new.org',
      host: 'smtp.new',
      port: 465,
      username: null,
      password: null,
    });
    req.flush(RELAYS[0]);
    await vi.waitFor(() => httpMock.expectOne('/api/mailserver/relays').flush(RELAYS));
    httpMock.expectOne('/api/mailserver/relay-exclusions').flush([]);
    await fixture.whenStable();
  });

  it('deletes a relay only after confirmation', async () => {
    const { el, httpMock } = await render();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const del = el.querySelector('tbody button.btn-outline-danger') as HTMLButtonElement;

    del.click();

    expect(confirmSpy).toHaveBeenCalled();
    httpMock.expectNone(r => r.method === 'DELETE');
  });
});
