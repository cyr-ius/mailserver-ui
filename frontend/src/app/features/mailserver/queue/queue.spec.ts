import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { QueueMessage } from '../../../core/mailserver.models';
import { Queue } from './queue';

function message(id: string, name: string, sender: string): QueueMessage {
  return {
    queue_id: id,
    queue_name: name,
    sender,
    recipients: ['dest@example.org'],
    message_size: 10,
    arrival_time: '2026-01-01T10:00:00Z',
    delay_reason: '',
  };
}

const SUMMARY = {
  messages: [
    message('AAA', 'deferred', 'alice@example.com'),
    message('BBB', 'active', 'bob@example.com'),
  ],
  counts: { deferred: 1, active: 1 },
};

async function render() {
  localStorage.clear();
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Queue);
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock.expectOne('/api/mailserver/queue').flush(SUMMARY);
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(el.querySelectorAll('tbody tr')).map(r => r.textContent ?? '');
  return { fixture, httpMock, el, rows };
}

describe('Queue', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the queued messages and narrows them with the search field', async () => {
    const { fixture, el, rows } = await render();
    expect(rows()).toHaveLength(2);

    const search = el.querySelector('input[type="search"]') as HTMLInputElement;
    search.value = 'bob@';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain('BBB');
  });

  it('filters by queue name', async () => {
    const { fixture, el, rows } = await render();

    const select = el.querySelector('select') as HTMLSelectElement;
    select.value = 'deferred';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain('AAA');
  });

  it('deletes a message after confirmation, then reloads the queue', async () => {
    const { fixture, httpMock, el } = await render();
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    (el.querySelector('tbody button.btn-outline-danger') as HTMLButtonElement).click();
    const req = httpMock.expectOne(r => r.method === 'DELETE');
    expect(req.request.url).toMatch(/\/api\/mailserver\/queue\/(AAA|BBB)$/);
    req.flush({ output: '' });
    await vi.waitFor(() =>
      httpMock.expectOne('/api/mailserver/queue').flush({ messages: [], counts: {} })
    );
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('.alert-success')).not.toBeNull();
  });

  it('does nothing when the deletion is not confirmed', async () => {
    const { el, httpMock } = await render();
    vi.spyOn(window, 'confirm').mockReturnValue(false);

    (el.querySelector('tbody button.btn-outline-danger') as HTMLButtonElement).click();

    httpMock.expectNone(r => r.method === 'DELETE');
  });
});
