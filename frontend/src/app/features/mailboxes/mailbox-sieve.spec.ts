import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { MailboxSieve } from './mailbox-sieve';

const URL = '/api/mailboxes/alice%40example.com/sieve';

async function settle(fixture: ComponentFixture<unknown>) {
  await fixture.whenStable();
  await new Promise(resolve => setTimeout(resolve));
  fixture.detectChanges();
}

async function render(configured = true) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(MailboxSieve);
  fixture.componentRef.setInput('email', 'alice@example.com');
  const notify = vi.fn();
  fixture.componentInstance.notify.subscribe(notify);
  fixture.detectChanges();
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock
    .expectOne(URL)
    .flush({ email: 'alice@example.com', content: 'keep;', configured, restart_required: false });
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, httpMock, el, notify };
}

describe('MailboxSieve', () => {
  afterEach(() => vi.restoreAllMocks());

  it('loads the script of the mailbox into the editor', async () => {
    const { el } = await render();

    expect((el.querySelector('textarea') as HTMLTextAreaElement).value).toBe('keep;');
  });

  it('saves the edited script and notifies the page', async () => {
    const { fixture, httpMock, el, notify } = await render();
    const textarea = el.querySelector('textarea') as HTMLTextAreaElement;
    textarea.value = 'stop;';
    textarea.dispatchEvent(new Event('input'));

    (el.querySelector('.btn-primary') as HTMLButtonElement).click();
    const req = httpMock.expectOne(URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ content: 'stop;' });
    req.flush({ email: 'alice@example.com', content: 'stop;', configured: true });
    await settle(fixture);

    expect(notify).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: 'mailboxes.sieveSaved' })
    );
  });

  it('removes the script only after confirmation', async () => {
    const { fixture, httpMock, el, notify } = await render();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    const remove = el.querySelector('.btn-outline-danger') as HTMLButtonElement;

    remove.click();
    httpMock.expectNone(r => r.method === 'DELETE');

    confirmSpy.mockReturnValue(true);
    remove.click();
    httpMock.expectOne(r => r.method === 'DELETE').flush(null);
    await settle(fixture);

    expect(notify).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: 'mailboxes.sieveRemoved' })
    );
    expect(el.querySelector('.btn-outline-danger')).toBeNull();
  });
});
